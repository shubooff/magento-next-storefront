/**
 * A calendar date (`YYYY-MM-DD`) in the store's locale (spec 03, section 8). Formatted in UTC, so
 * the date shown is the date stored, whatever the server's time zone.
 */
export function formatDate(date: string, locale: string): string {
  const value = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(value.getTime())) return date;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(value);
}
