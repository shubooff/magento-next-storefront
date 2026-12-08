import { Button } from "@base-ui/react/button";

import { pagerVariants } from "@/components/ui/pager-variants";

// Base UI is imported in components/ui/ (rule 26).
export function PagerButton({ current }: { current: boolean }) {
  return <Button className={pagerVariants({ look: current ? "current" : "default" })} />;
}
