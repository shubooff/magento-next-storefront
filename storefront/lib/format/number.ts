/** A count or other plain number in the store's locale (spec 03, section 8). */
export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

/**
 * The CLDR plural category of `value` in `language`, to pick a message's singular or plural form.
 * `language` is the messages' own, `t("catalogue.language")`, not the store's locale: a store
 * without a catalogue reads English, whose plural forms are not its locale's (#350).
 */
export function pluralCategory(value: number, language: string): Intl.LDMLPluralRule {
  return new Intl.PluralRules(language).select(value);
}
