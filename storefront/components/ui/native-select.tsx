import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { ChevronDownIcon } from "lucide-react";

// The browser's own `<select>`, which is the design system's select (`nl-select-native`): it works
// before the page hydrates, opens the phone's own picker, and costs no script. `Select` (Base UI)
// is for a list that needs more than text in its options.

/**
 * `default` is `nl-select-native`: 36 px like `nl-input`, its chevron 10 px from the end; 16 px
 * text below `md`, where iOS Safari zooms in on a smaller field (spec 07 section 6). `sm` is 32 px,
 * for the editor's dense rows.
 */
const nativeSelectVariants = cva(
  "w-full min-w-0 appearance-none truncate rounded-md border border-input bg-background pe-[34px] text-foreground transition-colors outline-none focus-visible:focus-ring disabled:cursor-not-allowed aria-invalid:border-2 aria-invalid:border-destructive",
  {
    variants: {
      size: {
        default:
          "min-h-9 py-[5px] ps-2.5 text-base aria-invalid:py-1 aria-invalid:ps-[9px] md:py-[7px] md:text-sm md:aria-invalid:py-1.5",
        sm: "h-8 py-1 ps-2.5 text-base aria-invalid:py-[3px] aria-invalid:ps-[9px] md:text-sm",
      },
    },
    defaultVariants: {
      size: "default",
    },
  },
);

type NativeSelectProps = Omit<React.ComponentProps<"select">, "size"> &
  VariantProps<typeof nativeSelectVariants>;

/** `className` goes on the wrapper (its width); the `<select>` fills it. */
function NativeSelect({ className, size, ...props }: NativeSelectProps) {
  return (
    <div
      className={cn(
        "group/native-select relative w-full max-w-full has-[select:disabled]:opacity-50",
        className,
      )}
      data-slot="native-select-wrapper"
    >
      <select data-slot="native-select" className={nativeSelectVariants({ size })} {...props} />
      <ChevronDownIcon
        className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
        data-slot="native-select-icon"
      />
    </div>
  );
}

function NativeSelectOption({ className, ...props }: React.ComponentProps<"option">) {
  return (
    <option
      data-slot="native-select-option"
      className={cn("bg-[Canvas] text-[CanvasText]", className)}
      {...props}
    />
  );
}

function NativeSelectOptGroup({ className, ...props }: React.ComponentProps<"optgroup">) {
  return (
    <optgroup
      data-slot="native-select-optgroup"
      className={cn("bg-[Canvas] text-[CanvasText]", className)}
      {...props}
    />
  );
}

export { NativeSelect, NativeSelectOptGroup, NativeSelectOption, nativeSelectVariants };
