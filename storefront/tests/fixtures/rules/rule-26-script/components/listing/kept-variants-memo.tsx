import { useMemo } from "react";

import { buttonVariants } from "@/components/ui/button-variants";

// A primitive's variants kept in a memo, then put on a link.
export function More({ wide }: { wide: boolean }) {
  const classes = useMemo(() => buttonVariants({ size: wide ? "lg" : "sm" }), [wide]);
  return <a href="/more" className={classes} />;
}
