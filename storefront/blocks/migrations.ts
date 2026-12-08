/**
 * Our own migrations of stored trees (spec 04, section 4.2, step 1). `SCHEMA_VERSION` is the version
 * the code writes; it is raised whenever a block's stored props change shape, with a migration from
 * the version before. `schema_version` is stored beside the JSON, not inside it (section 4.3).
 */

export const SCHEMA_VERSION = 1;

/** A stored tree in Puck's shape, before validation. */
export type StoredTree = {
  readonly root: { readonly props?: Readonly<Record<string, unknown>> };
  readonly content: readonly unknown[];
  readonly zones?: Readonly<Record<string, readonly unknown[]>>;
};

/**
 * Whether Puck's own `migrate()` has anything to do: it moves a root's props under `root.props` and
 * DropZone `zones` into slots, and logs on every call, so it runs only for such a tree. Trees saved by
 * Puck 0.24 have neither.
 */
export function needsPuckMigration(tree: {
  readonly root?: unknown;
  readonly zones?: unknown;
}): boolean {
  const root = tree.root;
  const rootProps =
    typeof root === "object" && root !== null && Object.keys(root).length > 0 && !("props" in root);
  const zones = typeof tree.zones === "object" && tree.zones !== null;
  return rootProps || (zones && Object.keys(tree.zones as object).length > 0);
}

type Migration = (tree: StoredTree) => StoredTree;

/** `MIGRATIONS[n]` turns a tree of schema version n into one of version n + 1. None yet. */
const MIGRATIONS: Readonly<Record<number, Migration>> = {};

/**
 * The tree migrated from `from` to `SCHEMA_VERSION`. A version newer than the code's (content saved by
 * a later deployment) is left as it is, and validation drops the blocks it no longer matches.
 */
export function migrateTo(
  tree: StoredTree,
  from: number,
  { to = SCHEMA_VERSION, migrations = MIGRATIONS } = {},
): StoredTree {
  let migrated = tree;
  for (let version = Math.max(from, 1); version < to; version++) {
    const step = migrations[version];
    if (!step) throw new Error(`No migration from schema version ${version}`);
    migrated = step(migrated);
  }
  return migrated;
}
