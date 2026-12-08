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
 * for the editor's dense rows. `multiple` is a `<select multiple>` drawn as `nl-input`, 64 px high
 * (the bundle board's multi-select), with no chevron; the wrapper picks it for a `multiple` select.
 */
const nativeSelectVariants = cva(
  "w-full min-w-0 rounded-md border border-input bg-background text-foreground transition-colors outline-none focus-visible:focus-ring disabled:cursor-not-allowed aria-invalid:border-2 aria-invalid:border-destructive",
  {
    variants: {
      size: {
        default:
          "min-h-9 appearance-none truncate py-[5px] ps-2.5 pe-[34px] text-base aria-invalid:py-1 aria-invalid:ps-[9px] md:py-[7px] md:text-sm md:aria-invalid:py-1.5",
        sm: "h-8 appearance-none truncate py-1 ps-2.5 pe-[34px] text-base aria-invalid:py-[3px] aria-invalid:ps-[9px] md:text-sm",
        multiple:
          "block h-16 px-2.5 py-[5px] text-base aria-invalid:px-[9px] aria-invalid:py-1 md:py-[7px] md:text-sm md:aria-invalid:py-1.5",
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
  const multiple = props.multiple === true;
  return (
    <div
      className={cn(
        "group/native-select relative w-full max-w-full has-[select:disabled]:opacity-50",
        className,
      )}
      data-slot="native-select-wrapper"
    >
      <select
        data-slot="native-select"
        className={nativeSelectVariants({ size: multiple ? "multiple" : size })}
        {...props}
      />
      {!multiple && (
        <ChevronDownIcon
          className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
          data-slot="native-select-icon"
        />
      )}
    </div>
  );
}

// The drop-down's list in the system's colours; not in a multi-select's box, where an option's own
// background would hide the browser's mark of a chosen option.
function NativeSelectOption({ className, ...props }: React.ComponentProps<"option">) {
  return (
    <option
      data-slot="native-select-option"
      className={cn(
        "[select:not([multiple])_&]:bg-[Canvas] [select:not([multiple])_&]:text-[CanvasText]",
        className,
      )}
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
