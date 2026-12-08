"use client";

import { Controller } from "react-hook-form";
import type { ComponentProps } from "react";
import type { Control, ControllerProps, DefaultValues, FieldValues, Path } from "react-hook-form";

import { FieldView } from "@/components/account/form-parts";
import { FIELD_ERRORS, type TextRule, accountRules } from "@/components/account/rules";
import { useServerForm } from "@/components/forms/server-form";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { ClientMessageKey } from "@/lib/i18n/translate";

// The account forms with two or more fields (sign-in, registration, the new password) on React
// Hook Form, as shadcn's forms are built (`useServerForm`, D-121): each field a `Controller` around
// `FieldView`. The fields are controlled, so they keep what was typed when React resets the form
// after its action. One-field forms use `FieldView` alone, without React Hook Form.

/**
 * An account form (`useServerForm`, D-121). A refused field's message is from `messages`, for the
 * browser's rules (`rules.ts`) and for the fields an action's `invalid` answer names alike.
 */
export function useAccountForm<Values extends FieldValues>(
  defaultValues: DefaultValues<Values>,
  messages: Readonly<Record<string, ClientMessageKey>> = FIELD_ERRORS,
) {
  const t = useTranslator();
  const rules = accountRules(t, useLocale(), messages);
  return { ...useServerForm<Values>({ defaultValues, message: rules.message }), rules };
}

/** `FieldView` as a React Hook Form field: its value, its rule and its refusal from the form. */
export function TextField<Values extends FieldValues>({
  control,
  name,
  rules,
  ...view
}: {
  control: Control<Values>;
  name: Path<Values>;
  /** The field's check in the browser (`rules.ts`); a text field's value is a string. */
  rules?: TextRule;
} & Omit<
  ComponentProps<typeof FieldView>,
  "name" | "value" | "defaultValue" | "onChange" | "onBlur" | "error"
>) {
  return (
    <Controller
      control={control}
      name={name}
      rules={rules as ControllerProps<Values>["rules"]}
      render={({ field, fieldState }) => (
        <FieldView {...view} {...field} error={fieldState.error?.message} />
      )}
    />
  );
}

/** `nl-check`: a 16 px box, 8 px before its label. */
export function CheckboxField<Values extends FieldValues>({
  control,
  name,
  label,
}: {
  control: Control<Values>;
  name: Path<Values>;
  label: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Label variant="choice">
          <Checkbox
            name={field.name}
            checked={field.value === true}
            onChange={(event) => field.onChange(event.target.checked)}
            onBlur={field.onBlur}
            ref={field.ref}
          />
          <span className="min-w-0 flex-1">{label}</span>
        </Label>
      )}
    />
  );
}
