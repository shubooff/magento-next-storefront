import { cn } from "cn";

/**
 * One line of text that has not arrived (D-113, spec 07 section 4.1): an inline block one line of
 * the surrounding element's own type tall (`1lh`) and `chars` characters wide (`ch`, at most the
 * line), so the element keeps its own box while its text is unknown. The painted bar is the type's
 * size (`1em`), centred in the line as the text would be; the line box around it is what counts for
 * layout. `lines` draws a paragraph: that many full lines, the last one `chars` wide. The bars pulse
 * after 300 ms and stand still under reduced motion. Hidden from assistive technology: the region
 * that waits says so (`aria-busy` on it, never on a bar).
 */
function Placeholder({
  chars,
  lines = 1,
  className,
}: {
  /** The width of the (last) line in characters of the element's font. */
  chars: number;
  /** How many lines the text takes; all but the last are full width. */
  lines?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-slot="placeholder"
      className={cn(lines > 1 && "inline-flex w-full flex-col align-top", className)}
    >
      {Array.from({ length: lines }, (_, index) => (
        <span
          key={index}
          className={BAR}
          style={{ width: index === lines - 1 ? `${chars}ch` : "100%" }}
        />
      ))}
    </span>
  );
}

// `align-top`, so the bar adds no descender space under the baseline and the line stays 1lh.
const BAR =
  "relative inline-block h-lh max-w-full align-top animate-placeholder motion-reduce:animate-none before:absolute before:inset-x-0 before:top-1/2 before:h-[1em] before:-translate-y-1/2 before:rounded-sm before:bg-muted";

export { Placeholder };
