const MEGABYTE = 1024 * 1024;

/**
 * A file's size in megabytes (1024 × 1024 bytes, as `MAX_UPLOAD_BYTES` counts them) with one
 * decimal, rounded down: a size is never shown as more than it is (#399). A file at or over a limit
 * that is a whole tenth of a megabyte (3.5 MB) therefore never reads as under it. The number alone;
 * the message around it says "MB".
 *
 * Floored here rather than with `roundingMode: "floor"`, which Firefox before 116 ignores.
 * `bytes * 10` is an integer and 2^20 a power of two, so the division and the floor are exact.
 */
export function formatMegabytes(bytes: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.floor((bytes * 10) / MEGABYTE) / 10);
}
