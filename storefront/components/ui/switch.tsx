"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cva } from "class-variance-authority";

// The design system's Switch (`nl-switch`, its bundle.css): a 36 × 20 px track with a 1 px `input`
// edge on `muted`, its 14 px thumb 2 px in; on, the track is `foreground` and the thumb `background`,
// moved 16 px. Both move in `duration-fast` with `ease-standard`. Its hit area reaches 12 px to
// each side and 8 px above and below (`after:`), so the 36 × 20 px control is a 60 × 36 px target
// (WCAG 2.5.8); a refused one takes the destructive edge.

const switchVariants = cva(
  "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-[9999px] border border-input bg-muted p-0 transition-[background-color,border-color] duration-fast ease-standard outline-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:focus-ring aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-checked:border-foreground data-checked:bg-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50",
);

const switchThumbVariants = cva(
  "pointer-events-none absolute top-0.5 left-0.5 block size-3.5 rounded-[9999px] bg-foreground transition-[translate] duration-fast ease-standard data-checked:translate-x-4 data-checked:bg-background",
);

function Switch({ className, ...props }: SwitchPrimitive.Root.Props & { className?: string }) {
  return (
    <SwitchPrimitive.Root data-slot="switch" className={switchVariants({ className })} {...props}>
      <SwitchPrimitive.Thumb data-slot="switch-thumb" className={switchThumbVariants()} />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
