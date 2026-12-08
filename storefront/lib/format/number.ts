/** A count or other plain number in the store's locale (spec 03, section 8). */
export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

/** The CLDR plural category of `value` in `locale`, to pick a message's singular or plural form. */
export function pluralCategory(value: number, locale: string): Intl.LDMLPluralRule {
  return new Intl.PluralRules(locale).select(value);
}
