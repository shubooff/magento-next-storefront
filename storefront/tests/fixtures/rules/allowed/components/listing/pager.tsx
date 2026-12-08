import { cn } from "cn";

import { pagerVariants } from "@/components/ui/pager-variants";

const ROW = "flex gap-2";

// Raw controls whose classes are a primitive's variants, a caller's, or a visually hidden label's,
// a native select marked with its reason, and inputs of types the rule does not cover (rule 26).
export function Pager({ className, wide }: { className: string; wide: boolean }) {
  return (
    <div className={ROW}>
      <button type="button" className={pagerVariants()}>
        1
      </button>
      <button type="button" className={cn(pagerVariants({ look: "current" }), "lg:hidden")}>
        2
      </button>
      <button type="button" className={wide ? pagerVariants() : pagerVariants({ look: "current" })}>
        3
      </button>
      <button type="button" className={className}>
        4
      </button>
      <label htmlFor="page" className="sr-only">
        Page
        <input id="page" type="number" />
      </label>
      <input type="text" aria-label="Search" className="h-9 px-2" />
      <select
        // primitive-exception: a native select the browser draws, as the boards' sort control is
        aria-label="Sort"
        className="h-9 rounded-md border px-2"
      >
        <option>Name</option>
      </select>
    </div>
  );
}
