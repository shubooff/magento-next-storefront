import {
  isEmail,
  MESSAGE_LENGTH,
  NAME_LENGTH,
  TELEPHONE,
  TELEPHONE_LENGTH,
} from "@/lib/contact/limits";
import { formatNumber } from "@/lib/format/number";
import type { ClientMessageKey, ClientTranslate } from "@/lib/i18n/translate";

import type { TextRule } from "@/components/account/rules";

// The contact form's checks in the browser (D-121): React Hook Form's own rules, from the limits the
// action's strict Zod schema uses (`lib/contact/limits.ts`). They only show errors sooner; the
// action's parse decides, and the fields it refuses come back with `setError`. Every field is checked
// trimmed, as the form sends it.

export type ContactField = "name" | "email" | "telephone" | "message";

/** A refused field's message, whatever rule it broke; the action's `invalid` fields use it too. */
const FIELD_ERRORS: Readonly<Record<ContactField, ClientMessageKey>> = {
  name: "contact.nameRequired",
  email: "account.emailInvalid",
  telephone: "contact.telephoneInvalid",
  message: "contact.messageRequired",
};

export function contactRules(t: ClientTranslate, locale: string) {
  const fieldMessage = (field: string) =>
    t(FIELD_ERRORS[field as ContactField] ?? "account.invalid");
  const tooLong = (max: number) => t("account.tooLong", { max: formatNumber(max, locale) });
  const length = (field: ContactField, limit: { min: number; max: number }): TextRule => ({
    validate: (value: string) => {
      const trimmed = value.trim();
      if (trimmed.length > limit.max) return tooLong(limit.max);
      return trimmed.length >= limit.min || fieldMessage(field);
    },
  });
  const rules: Record<ContactField, TextRule> = {
    name: length("name", NAME_LENGTH),
    email: { validate: (value: string) => isEmail(value.trim()) || fieldMessage("email") },
    telephone: {
      validate: (value: string) => {
        const trimmed = value.trim();
        if (trimmed === "") return true;
        if (trimmed.length > TELEPHONE_LENGTH.max) return tooLong(TELEPHONE_LENGTH.max);
        return TELEPHONE.test(trimmed) || fieldMessage("telephone");
      },
    },
    message: length("message", MESSAGE_LENGTH),
  };
  return { rules, fieldMessage };
}
