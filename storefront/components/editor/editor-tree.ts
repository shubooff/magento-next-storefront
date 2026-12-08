import { migrate } from "@puckeditor/core";
import type { Data } from "@puckeditor/core";

import { editorConfig } from "@/blocks/config.editor";
import { migrateTo, needsPuckMigration, SCHEMA_VERSION } from "@/blocks/migrations";
import type { StoredTree } from "@/blocks/migrations";

/**
 * Why the canvas may show a tree but not save it: `unreadable` (the stored text is not a tree, or a
 * migration failed: the canvas is empty, and saving would overwrite the real draft with nothing) or
 * `newer` (a later deployment saved it with a schema version this code does not know: saving would
 * store that data under this code's version, and the later code would migrate it again).
 */
export type CanvasProblem = "unreadable" | "newer";

export type EditorTree = { readonly data: Data; readonly problem: CanvasProblem | null };

const EMPTY: Data = { root: { props: {} }, content: [] };

/**
 * A stored tree as the canvas opens it: migrated by Puck and by us, never validated, so the editor
 * shows a block the code no longer knows (Puck's "No configuration for …") rather than losing it.
 */
export function editorTree(json: string, schemaVersion: number): EditorTree {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== "object" || parsed === null || !Array.isArray((parsed as Data).content)) {
      return { data: EMPTY, problem: "unreadable" };
    }
    if (schemaVersion > SCHEMA_VERSION) return { data: parsed as Data, problem: "newer" };
    const puck = needsPuckMigration(parsed)
      ? (migrate(parsed as Data, editorConfig) as unknown as StoredTree)
      : (parsed as StoredTree);
    return { data: migrateTo(puck, schemaVersion) as unknown as Data, problem: null };
  } catch {
    return { data: EMPTY, problem: "unreadable" };
  }
}
