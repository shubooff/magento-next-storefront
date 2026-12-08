import { NAME_LENGTH, PASSWORD_LENGTH, isEmail } from "@/lib/customer/limits";
import { formatNumber } from "@/lib/format/number";
import type { ClientMessageKey, ClientTranslate } from "@/lib/i18n/translate";

// The account forms' checks in the browser (D-121): React Hook Form's own rules, from the limits the
// actions' strict Zod schemas use (`lib/customer/limits.ts`). They only show errors sooner, with no
// Zod in the browser; the action's parse decides, and what it refuses comes back with `setError`.

/** A text field's rule: true when it passes, else its message. */
export type TextRule = { readonly validate: (value: string) => true | string };

/** A refused field's message, whatever rule it broke; the actions' `invalid` fields use it too. */
export const FIELD_ERRORS: Readonly<Record<string, ClientMessageKey>> = {
  email: "account.emailInvalid",
  password: "account.passwordRequired",
  firstName: "account.firstNameRequired",
  lastName: "account.lastNameRequired",
};

/** Each field's rule; the address and names are checked trimmed, as the forms send them. */
export function accountRules(t: ClientTranslate, locale: string, messages = FIELD_ERRORS) {
  const message = (field: string) => t(messages[field] ?? "account.invalid");
  const tooLong = (max: number) => t("account.tooLong", { max: formatNumber(max, locale) });
  const name = (field: string): TextRule => ({
    validate: (value: string) => {
      const trimmed = value.trim();
      if (trimmed.length > NAME_LENGTH.max) return tooLong(NAME_LENGTH.max);
      return trimmed.length >= NAME_LENGTH.min || message(field);
    },
  });
  const rules: Record<"email" | "password" | "firstName" | "lastName", TextRule> = {
    email: { validate: (value: string) => isEmail(value.trim()) || message("email") },
    password: {
      validate: (value: string) => {
        if (value.length > PASSWORD_LENGTH.max) return tooLong(PASSWORD_LENGTH.max);
        return value.length >= PASSWORD_LENGTH.min || message("password");
      },
    },
    firstName: name("firstName"),
    lastName: name("lastName"),
  };
  return { ...rules, message };
}
