"use client";

import * as React from "react";
import { NumberField as NumberFieldPrimitive } from "@base-ui/react/number-field";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { MinusIcon, PlusIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import {
  numberFieldGroupVariants,
  numberFieldInputVariants,
} from "@/components/ui/number-field-variants";

// A whole number with its stepper (Base UI's NumberField): arrow keys, Home and End step the value
// in the field, the buttons step it on press and repeat while held. The field is a text input
// with a numeric keyboard; its name is the caller's `aria-label` (or a `Label`'s `htmlFor` on
// `NumberField`'s `id`). Base UI's English `aria-roledescription` and button labels are replaced by
// the caller's (spec 07 section 4, rule 1).

function NumberField({ className, ...props }: NumberFieldPrimitive.Root.Props) {
  return (
    <NumberFieldPrimitive.Root
      data-slot="number-field"
      className={cn("inline-flex shrink-0", className)}
      {...props}
    />
  );
}

function NumberFieldGroup({ className, ...props }: NumberFieldPrimitive.Group.Props) {
  return (
    <NumberFieldPrimitive.Group
      data-slot="number-field-group"
      className={cn(numberFieldGroupVariants(), className)}
      {...props}
    />
  );
}

function NumberFieldInput({
  className,
  variant,
  ...props
}: NumberFieldPrimitive.Input.Props & VariantProps<typeof numberFieldInputVariants>) {
  return (
    <NumberFieldPrimitive.Input
      data-slot="number-field-input"
      aria-roledescription={undefined}
      className={cn(numberFieldInputVariants({ variant }), className)}
      {...props}
    />
  );
}

type StepProps = Omit<NumberFieldPrimitive.Increment.Props, "aria-label"> & {
  /** The button's name, from the message catalogue. */
  label: string;
};

// The buttons are ghost icon buttons (square inside the group's edge) and stay in the tab order,
// as the stepper's buttons were before NumberField (Base UI takes them out and leaves the arrow
// keys).

function NumberFieldDecrement({ className, label, children, ...props }: StepProps) {
  return (
    <NumberFieldPrimitive.Decrement
      data-slot="number-field-decrement"
      aria-label={label}
      tabIndex={0}
      className={cn(buttonVariants({ variant: "ghost", size: "icon" }), className)}
      {...props}
    >
      {children ?? <MinusIcon aria-hidden="true" className="size-4" />}
    </NumberFieldPrimitive.Decrement>
  );
}

function NumberFieldIncrement({ className, label, children, ...props }: StepProps) {
  return (
    <NumberFieldPrimitive.Increment
      data-slot="number-field-increment"
      aria-label={label}
      tabIndex={0}
      className={cn(buttonVariants({ variant: "ghost", size: "icon" }), className)}
      {...props}
    >
      {children ?? <PlusIcon aria-hidden="true" className="size-4" />}
    </NumberFieldPrimitive.Increment>
  );
}

export {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
};
