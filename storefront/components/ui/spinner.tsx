import { cn } from "cn";
import { Loader2Icon } from "lucide-react";

function Spinner({
  className,
  label,
  ...props
}: React.ComponentProps<"svg"> & {
  /** The status read to assistive technology, such as "Loading"; without it the spinner is decorative. */
  label?: string;
}) {
  return (
    <Loader2Icon
      data-slot="spinner"
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
