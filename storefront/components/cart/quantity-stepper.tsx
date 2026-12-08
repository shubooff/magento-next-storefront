"use client";

import { MinusIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import {
  numberFieldGroupVariants,
  numberFieldInputVariants,
} from "@/components/ui/number-field-variants";

/**
 * The design system's QuantityStepper (`nl-stepper`): "−", the quantity and "+" in one 1 px input
 * edge, with the number field's classes (`number-field-variants.ts`). Native buttons and a native
 * input rather than Base UI's NumberField, which would add about 8 KB to the product and cart
 * routes, already near the 280 KB budget (D-121). The field takes a typed quantity on Enter or
 * when it loses focus, a whole number from `min` to `max`; anything else puts the current quantity
 * back. Its text is 16 px below `md`, where iOS Safari zooms in on a smaller field (spec 07 section
 * 6, D-105).
 */
export function QuantityStepper({
  value,
  onChange,
  label,
  decreaseLabel,
  increaseLabel,
  min = 1,
  max,
  disabled = false,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  decreaseLabel: string;
  increaseLabel: string;
  min?: number;
  max: number;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const typed = Number(draft);
    if (Number.isInteger(typed) && typed >= min && typed <= max && typed !== value) {
      onChange(typed);
    }
  };
  const step = (by: number) => {
    const next = Math.min(max, Math.max(min, value + by));
    if (next !== value) onChange(next);
  };
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="quantity-stepper"
      className={numberFieldGroupVariants()}
    >
      <button
        type="button"
        aria-label={decreaseLabel}
        disabled={disabled || value <= min}
        onClick={() => step(-1)}
        className={buttonVariants({ variant: "ghost", size: "icon" })}
      >
        <MinusIcon aria-hidden="true" className="size-4" />
      </button>
      <input
        data-slot="quantity-value"
        inputMode="numeric"
        aria-label={label}
        value={draft ?? String(value)}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ""))}
        onBlur={commit}
        onKeyDown={(event) => {
          // The arrow keys step as a number field's do; Enter takes a typed quantity.
          if (event.key === "Enter") commit();
          else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            if (draft === null) step(event.key === "ArrowUp" ? 1 : -1);
          }
        }}
        className={numberFieldInputVariants({ variant: "stepper" })}
      />
      <button
        type="button"
        aria-label={increaseLabel}
        disabled={disabled || value >= max}
        onClick={() => step(1)}
        className={buttonVariants({ variant: "ghost", size: "icon" })}
      >
        <PlusIcon aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
