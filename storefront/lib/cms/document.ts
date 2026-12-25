import "server-only";

import { z } from "zod";

import { EditorRestNotConfigured, editorRest } from "@/lib/magento/editor-rest";
import type { EditorRestMethod, EditorRestResult } from "@/lib/magento/editor-rest";
import type { StoreContext } from "@/lib/store/request";

import type {
  EditorDocument,
  EditorEntity,
  EditorFailure,
  EditorOutcome,
  EditorRevisionPage,
  EditorRevisionTree,
  UploadedMedia,
} from "./types";

// The editor's document calls to Magento (spec 04, sections 3.3 and 5): each one signed, with the
// editor session's token, in the store of the request. Magento checks the session, the admin and the
// permission on every call; its refusals become an `EditorFailure`.

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const time = z.string().min(1);
// Magento leaves a field out of its answer when its value is null.
const optional = <T extends z.ZodType>(schema: T) =>
  schema.nullish().transform((value) => value ?? null);

const DocumentAnswer = z.object({
  type: z.enum(["cms-page", "cms-block"]),
  id,
  title: z.string(),
  identifier: z.string(),
  is_active: z.boolean(),
  content_heading: optional(z.string()),
  meta_description: optional(z.string()),
  // A Magento of an earlier release sends none.
  used_on: optional(
    z.array(
      z.object({ kind: z.enum(["category", "product"]), count: id, names: z.array(z.string()) }),
    ),
  ),
  json: z.string(),
  schema_version: id,
  lock_version: count,
  has_unpublished_changes: z.boolean(),
  draft_updated_at: optional(time),
  published_revision: optional(id),
  published_at: optional(time),
});

const UploadedAnswer = z.object({
  path: z.string().regex(/^wysiwyg\/storefront\/[A-Za-z0-9_./-]+\.(?:jpg|png|gif|webp|mp4|webm)$/),
  width: count,
  height: count,
  mime: z.string(),
  size: id,
});
const DraftSavedAnswer = z.object({ lock_version: count, saved_at: time });
const PublishedAnswer = z.object({ revision: id, published_at: time, lock_version: count });
const RevisionAnswer = z.object({
  revision: id,
  schema_version: id,
  created_at: time,
  author_name: optional(z.string()),
  note: optional(z.string()),
  is_published: z.boolean(),
});
const RevisionTreeAnswer = RevisionAnswer.extend({ json: z.string() });
const RevisionListAnswer = z.object({
  items: z.array(RevisionAnswer),
  total: count,
  page: id,
  page_size: id,
});

function toDocument(answer: z.infer<typeof DocumentAnswer>): EditorDocument {
  return {
    type: answer.type,
    id: answer.id,
    title: answer.title,
    identifier: answer.identifier,
    isActive: answer.is_active,
    heading: answer.content_heading,
    description: answer.meta_description,
    usedOn: answer.used_on ?? [],
    json: answer.json,
    schemaVersion: answer.schema_version,
    lockVersion: answer.lock_version,
    hasUnpublishedChanges: answer.has_unpublished_changes,
    draftUpdatedAt: answer.draft_updated_at,
    publishedRevision: answer.published_revision,
    publishedAt: answer.published_at,
  };
}

function toRevision(answer: z.infer<typeof RevisionAnswer>) {
  return {
    revision: answer.revision,
    schemaVersion: answer.schema_version,
    createdAt: answer.created_at,
    authorName: answer.author_name,
    note: answer.note,
    isPublished: answer.is_published,
  };
}

const lockOf = (parameters: unknown): number | null => {
  const parsed = z.object({ lock_version: count }).safeParse(parameters);
  return parsed.success ? parsed.data.lock_version : null;
};

/** Magento's refusal as the editor shows it (spec 04, section 5, step 5). */
export function editorFailure(
  result: Extract<EditorRestResult, { ok: false }>,
  call: string,
): EditorFailure {
  switch (result.status) {
    case 401:
      return { ok: false, reason: "expired" };
    case 403:
      return { ok: false, reason: "forbidden" };
    case 404:
      return { ok: false, reason: "notFound" };
    case 409: {
      const lockVersion = lockOf(result.parameters);
      if (lockVersion !== null) return { ok: false, reason: "conflict", lockVersion };
      break;
    }
    case 400:
      // An invalid tree, nothing to publish, or the storefront's own fault: a wrong
      // EDITOR_HMAC_SECRET or a clock out of step.
      console.error("editor: Magento refused the call", { call, message: result.message });
      return { ok: false, reason: "rejected" };
  }
  console.error("editor: the call failed", {
    call,
    status: result.status,
    message: result.message,
  });
  return { ok: false, reason: "failed" };
}

async function call<S extends z.ZodType, T extends object>(
  store: StoreContext,
  token: string,
  method: EditorRestMethod,
  path: string,
  body: unknown,
  answer: S,
  map: (data: z.infer<S>) => T,
): Promise<EditorOutcome<T>> {
  const name = `${method} ${path}`;
  let result: EditorRestResult;
  try {
    result = await editorRest(store, method, path, {
      session: token,
      ...(body !== undefined && { body }),
    });
  } catch (error) {
    if (!(error instanceof EditorRestNotConfigured)) throw error;
    console.error("editor: not configured", { call: name });
    return { ok: false, reason: "failed" };
  }
  if (!result.ok) return editorFailure(result, name);
  const parsed = answer.safeParse(result.data);
  if (!parsed.success) {
    console.error("editor: Magento's answer has an unexpected shape", { call: name });
    return { ok: false, reason: "failed" };
  }
  return { ok: true, ...map(parsed.data) };
}

const documentPath = ({ type, id }: EditorEntity) => `/document/${type}/${id}`;

/** The document the editor opens with. */
export function fetchEditorDocument(
  store: StoreContext,
  token: string,
  entity: EditorEntity,
): Promise<EditorOutcome<{ document: EditorDocument }>> {
  return call(store, token, "GET", documentPath(entity), undefined, DocumentAnswer, (data) => ({
    document: toDocument(data),
  }));
}

/** Saves the tree as the draft; a first save sends lock version 0. Emits no cache tag. */
export function saveEditorDraft(
  store: StoreContext,
  token: string,
  entity: EditorEntity,
  draft: { readonly json: string; readonly lockVersion: number; readonly schemaVersion: number },
): Promise<EditorOutcome<{ lockVersion: number; savedAt: string }>> {
  const body = {
    json: draft.json,
    lock_version: draft.lockVersion,
    schema_version: draft.schemaVersion,
  };
  return call(
    store,
    token,
    "PUT",
    `${documentPath(entity)}/draft`,
    body,
    DraftSavedAnswer,
    (data) => ({ lockVersion: data.lock_version, savedAt: data.saved_at }),
  );
}

/** Publishes the saved draft as a new revision; the lock version stays as it is. */
export function publishEditorDraft(
  store: StoreContext,
  token: string,
  entity: EditorEntity,
  publish: { readonly lockVersion: number; readonly note?: string | undefined },
): Promise<EditorOutcome<{ revision: number; publishedAt: string; lockVersion: number }>> {
  const body = {
    lock_version: publish.lockVersion,
    ...(publish.note !== undefined && { note: publish.note }),
  };
  return call(
    store,
    token,
    "POST",
    `${documentPath(entity)}/publish`,
    body,
    PublishedAnswer,
    (data) => ({
      revision: data.revision,
      publishedAt: data.published_at,
      lockVersion: data.lock_version,
    }),
  );
}

/** Drops the unpublished changes and answers the document as it now is. */
export function discardEditorDraft(
  store: StoreContext,
  token: string,
  entity: EditorEntity,
  lockVersion: number,
): Promise<EditorOutcome<{ document: EditorDocument }>> {
  return call(
    store,
    token,
    "POST",
    `${documentPath(entity)}/discard-draft`,
    { lock_version: lockVersion },
    DocumentAnswer,
    (data) => ({ document: toDocument(data) }),
  );
}

/** One page of the revisions, newest first. */
export function fetchEditorRevisions(
  store: StoreContext,
  token: string,
  entity: EditorEntity,
  page: number,
): Promise<EditorOutcome<{ revisions: EditorRevisionPage }>> {
  return call(
    store,
    token,
    "GET",
    `${documentPath(entity)}/revisions?page=${page}`,
    undefined,
    RevisionListAnswer,
    (data) => ({
      revisions: {
        items: data.items.map(toRevision),
        total: data.total,
        page: data.page,
        pageSize: data.page_size,
      },
    }),
  );
}

/** One revision with its tree, for the revision preview. */
export function fetchEditorRevision(
  store: StoreContext,
  token: string,
  entity: EditorEntity,
  revision: number,
): Promise<EditorOutcome<{ revision: EditorRevisionTree }>> {
  return call(
    store,
    token,
    "GET",
    `${documentPath(entity)}/revisions/${revision}`,
    undefined,
    RevisionTreeAnswer,
    (data) => ({ revision: { ...toRevision(data), json: data.json } }),
  );
}

/** Copies a revision into the draft; publishing it is a separate step. */
export function restoreEditorRevision(
  store: StoreContext,
  token: string,
  entity: EditorEntity,
  revision: number,
  lockVersion: number,
): Promise<EditorOutcome<{ document: EditorDocument }>> {
  return call(
    store,
    token,
    "POST",
    `${documentPath(entity)}/revisions/${revision}/restore`,
    { lock_version: lockVersion },
    DocumentAnswer,
    (data) => ({ document: toDocument(data) }),
  );
}

/** Ends the editor session at Magento. */
export function closeEditorSession(
  store: StoreContext,
  token: string,
): Promise<EditorOutcome<object>> {
  return call(store, token, "DELETE", "/editor-session", undefined, z.literal(true), () => ({}));
}

// Up to 4.7 MB of base64 that Magento signs over and decodes with GD (up to 40 megapixels): on
// staging's small server that can outlast the 10 s of the other editor calls, and a timeout would
// report as failed an upload Magento went on to store.
const UPLOAD_TIMEOUT_MS = 30_000;

/**
 * Uploads an image, or the Hero's video, to Magento's media folder (spec 04, sections 3.3 and 3.5);
 * Magento checks its type, size and an image's dimensions again and answers 400 with the reason for a
 * file it refuses.
 */
export async function uploadEditorMedia(
  store: StoreContext,
  token: string,
  file: { readonly name: string; readonly bytes: Uint8Array },
): Promise<
  EditorOutcome<{ media: UploadedMedia }> | { ok: false; reason: "invalid"; message: string }
> {
  const body = { file_name: file.name, content: Buffer.from(file.bytes).toString("base64") };
  let result: EditorRestResult;
  try {
    result = await editorRest(store, "POST", "/media", {
      session: token,
      body,
      timeoutMs: UPLOAD_TIMEOUT_MS,
    });
  } catch (error) {
    if (!(error instanceof EditorRestNotConfigured)) throw error;
    console.error("editor: not configured", { call: "POST /media" });
    return { ok: false, reason: "failed" };
  }
  if (!result.ok) {
    // Magento marks a 400 for a file it refuses, whose message says why; any other 400 is the
    // storefront's fault (a rejected signature) and is logged.
    if (
      result.status === 400 &&
      z.object({ reason: z.literal("image") }).safeParse(result.parameters).success
    ) {
      return { ok: false, reason: "invalid", message: result.message };
    }
    return editorFailure(result, "POST /media");
  }
  const parsed = UploadedAnswer.safeParse(result.data);
  if (!parsed.success) {
    console.error("editor: Magento's answer has an unexpected shape", { call: "POST /media" });
    return { ok: false, reason: "failed" };
  }
  return { ok: true, media: parsed.data };
}
