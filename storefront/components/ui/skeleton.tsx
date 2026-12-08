import { cn } from "cn";

/**
 * A shape sized by its classes, for the few loading states with no view of their own to draw (the
 * editor): the design system's `nl-skeleton`, the muted fill at `radius-sm` with its pulse, delayed
 * 300 ms and still under reduced motion (D-113). Shop content uses its own view with `Placeholder`
 * text, or `LoadingRegion` (spec 07 section 4.1). A shape is hidden from assistive technology; one
 * that is itself the loading region (`aria-busy`) is not, so its busy state is heard.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden={props["aria-busy"] ? undefined : true}
      data-slot="skeleton"
      className={cn(
        "animate-placeholder rounded-sm bg-muted motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
