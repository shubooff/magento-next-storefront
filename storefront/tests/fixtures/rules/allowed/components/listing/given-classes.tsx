import { cn } from "cn";
import type { VariantProps } from "class-variance-authority";

import { isSitePath } from "@/components/ui/link";
import type { pagerVariants } from "@/components/ui/pager-variants";

type Look = VariantProps<typeof pagerVariants>["look"];

// Values the component was given, read as a member, through a fallback or in cn(); another
// components/ui/ export kept in a local; a layout string whose name only starts like "pager";
// and a type import of cva's types (rule 26).
export function Given(props: { className?: string; href: string; look?: Look }) {
  const internal = isSitePath(props.href);
  const pageRows = "grid grid-cols-2 gap-4";
  return (
    <div className={pageRows} data-internal={internal} data-look={props.look}>
      <button type="button" className={props.className}>
        1
      </button>
      <button type="button" className={props.className ?? undefined}>
        2
      </button>
      <button type="button" className={cn(props.className)}>
        3
      </button>
      <button
        /* primitive-exception: a native control the browser draws,
           kept so it works before the bundle loads */
        type="submit"
        className="px-2"
      >
        4
      </button>
    </div>
  );
}
