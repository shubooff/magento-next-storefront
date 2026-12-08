import { cn } from "cn";
import { ChevronRightIcon } from "lucide-react";

import type { ButtonStyle } from "@/blocks/shared/action";
import { buttonVariants } from "@/components/ui/button-variants";
import type { ButtonVariant } from "@/components/ui/button-variants";
import { Link } from "@/components/ui/link";

/**
 * A call to action resolved to a URL: a site path, an http(s) URL, `mailto:` or `tel:`. `style`: the
 * button's look, when the block's action has one (#331, D-137).
 */
export type ResolvedAction = {
  readonly label: string;
  readonly href: string;
  readonly style?: ButtonStyle;
};

/** Each button style as the design system's button (`nl-btn`). */
const VARIANT: Readonly<Record<ButtonStyle, ButtonVariant>> = {
  primary: "default",
  secondary: "outline",
  link: "link",
};

/**
 * A block's call to action as the design system's button: the signal button (`primary`), the outline
 * one (`secondary`) or an underlined link (`link`), at the block's size: `lg` (44 px; the Hero's and
 * the Banner's) or the default (36 px; MediaText's). The action's own style wins over the block's
 * default `look` for the slot. `next` adds the chevron after the label (the Banner's "Shop the sale ›").
 */
export function ActionLink({
  action,
  look,
  size = "lg",
  next = false,
  className,
}: {
  action: ResolvedAction;
  look: ButtonStyle;
  size?: "lg" | "default";
  next?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={action.href}
      className={cn(buttonVariants({ variant: VARIANT[action.style ?? look], size }), className)}
    >
      {action.label}
      {next ? <ChevronRightIcon aria-hidden="true" className="size-4" /> : null}
    </Link>
  );
}
