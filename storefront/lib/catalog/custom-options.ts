import type { CustomOption } from "@/lib/catalog/types";
import type { CartLineOption, CustomOptionsInput } from "@/lib/cart/types";
import { MAX_ENTERED_LENGTH } from "@/lib/cart/types";
import { formatDate } from "@/lib/format/date";

// What the shopper has filled in of a product's custom options (spec 05, section 4.4; D-150), and
// how it becomes the add's `custom` part and the line's options. Pure, client and server.

/** A typed option's text, or a choice's chosen value UIDs, by the option's UID. */
export type CustomValues = Readonly<Record<string, string | readonly string[]>>;

/** Why an option cannot be sent as it is: the browser's check before the add (D-121's rules). */
export type CustomOptionProblem = "required" | "too-long" | "date";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A typed option's text as it is sent: trimmed, as Magento keeps it. */
function typed(values: CustomValues, option: CustomOption): string {
  const value = values[option.uid];
  return typeof value === "string" ? value.trim() : "";
}

/** The chosen values of a choice that are among its values, in the option's order. */
function chosen(values: CustomValues, option: CustomOption): string[] {
  const value = values[option.uid];
  const uids = new Set(typeof value === "string" ? (value ? [value] : []) : (value ?? []));
  return option.values.flatMap((v) => (uids.has(v.uid) ? [v.uid] : []));
}

/** The character limit the browser checks: the option's own, within the action's. */
export function characterLimit(option: CustomOption): number {
  return option.maxCharacters > 0
    ? Math.min(option.maxCharacters, MAX_ENTERED_LENGTH)
    : MAX_ENTERED_LENGTH;
}

/** Each option that cannot be sent as it is, by its UID; empty when the add can go. */
export function customOptionProblems(
  options: readonly CustomOption[],
  values: CustomValues,
): Map<string, CustomOptionProblem> {
  const problems = new Map<string, CustomOptionProblem>();
  for (const option of options) {
    if (option.values.length > 0) {
      if (option.required && chosen(values, option).length === 0) {
        problems.set(option.uid, "required");
      }
      continue;
    }
    const text = typed(values, option);
    if (!text) {
      if (option.required) problems.set(option.uid, "required");
    } else if (option.input === "date" ? !DATE.test(text) : text.length > characterLimit(option)) {
      problems.set(option.uid, option.input === "date" ? "date" : "too-long");
    }
  }
  return problems;
}

/**
 * The add's custom options and the line's options as the drawer shows them until Magento
 * answers: a typed option's text, a date in the store's format, a choice's values' titles. Null
 * while an option cannot be sent (`customOptionProblems`). A date goes as Magento's GraphQL reads
 * one, `Y-m-d H:i:s`, at midnight. A single choice of one value goes as one value: Magento's
 * provider makes it a plain value, which its checkbox and multi-select types take too.
 */
export function customOptionsChoice(
  options: readonly CustomOption[],
  values: CustomValues,
  locale: string,
): { input: CustomOptionsInput; labels: CartLineOption[] } | null {
  if (customOptionProblems(options, values).size > 0) return null;
  const selected: string[] = [];
  const entered: { uid: string; value: string }[] = [];
  const labels: CartLineOption[] = [];
  for (const option of options) {
    if (option.values.length > 0) {
      const uids = chosen(values, option);
      if (uids.length === 0) continue;
      selected.push(...uids);
      const titles = option.values.flatMap((v) => (uids.includes(v.uid) ? [v.title] : []));
      labels.push({ label: option.title, value: titles.join(", ") });
      continue;
    }
    const text = typed(values, option);
    if (!text) continue;
    if (option.input === "date") {
      entered.push({ uid: option.uid, value: `${text} 00:00:00` });
      labels.push({ label: option.title, value: formatDate(text, locale) });
    } else {
      entered.push({ uid: option.uid, value: text });
      labels.push({ label: option.title, value: text });
    }
  }
  return { input: { selected, entered }, labels };
}
