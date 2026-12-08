import type { EditorEntity } from "./types";

/**
 * The page or block an editor URL names (`/editor/<type>/<id>`, `/editor/preview/<type>/<id>`; spec
 * 04, section 6), or null for another kind of content or an ID Magento cannot have.
 */
export function editorEntity(type: string, id: string): EditorEntity | null {
  if ((type !== "cms-page" && type !== "cms-block") || !/^[1-9]\d{0,9}$/.test(id)) return null;
  const number = Number(id);
  return number <= 2_147_483_647 ? { type, id: number } : null;
}

/** The editor's URL of a page or block, and its full-page preview's. */
export const editorPath = ({ type, id }: EditorEntity) => `/editor/${type}/${id}`;
export const previewPath = ({ type, id }: EditorEntity) => `/editor/preview/${type}/${id}`;
