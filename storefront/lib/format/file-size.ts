const MEGABYTE = 1024 * 1024;

/**
 * A file's size in megabytes (1024 × 1024 bytes, as `MAX_UPLOAD_BYTES` counts them) with one
 * decimal, rounded down: a file over a limit is never shown at the limit (#399). The number alone;
 * the message around it says "MB".
 */
export function formatMegabytes(bytes: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    roundingMode: "floor",
  }).format(bytes / MEGABYTE);
}
