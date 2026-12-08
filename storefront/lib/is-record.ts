/** A plain JSON object: not null and not an array. The one copy of this guard (#345). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
