// How product URLs are split into sitemap shards (spec 02, section 9). Pure, so it is unit-tested.

/** At most this many URLs per product shard, so one cache entry stays far below 2 MB. */
export const PRODUCTS_PER_SHARD = 5000;

/**
 * Collects the keyset cursor each shard starts after: 0 for the first shard, then the ID of every
 * PRODUCTS_PER_SHARD-th URL that has a URL after it. Feed it the IDs in order, page by page.
 */
export class ShardStarts {
  readonly starts: number[] = [];
  private count = 0;
  private boundary: number | null = 0;

  add(ids: readonly number[]): void {
    for (const id of ids) {
      if (this.boundary !== null) {
        this.starts.push(this.boundary);
        this.boundary = null;
      }
      this.count += 1;
      if (this.count % PRODUCTS_PER_SHARD === 0) this.boundary = id;
    }
  }
}

/** Shard `shard` (1-based) holds the IDs after `after`, up to and including `through` (null: no end). */
export function shardRange(
  starts: readonly number[],
  shard: number,
): { after: number; through: number | null } | null {
  if (!Number.isSafeInteger(shard) || shard < 1 || shard > starts.length) return null;
  return { after: starts[shard - 1]!, through: shard < starts.length ? starts[shard]! : null };
}
