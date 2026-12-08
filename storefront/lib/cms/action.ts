"use server";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { requestStore } from "@/lib/session/context";
import { clearEditorSession, readEditorSession } from "@/lib/session/cookies";
import type { StoreContext } from "@/lib/store/request";

import {
  closeEditorSession,
  discardEditorDraft,
  fetchEditorDocument,
  fetchEditorRevision,
  fetchEditorRevisions,
  publishEditorDraft,
  restoreEditorRevision,
  saveEditorDraft,
} from "./document";
import { checkTree, referenceWarnings } from "./publish-check";
import type {
  EditorDocument,
  EditorFailure,
  EditorOutcome,
  EditorRevisionPage,
  EditorRevisionTree,
  PublishRefusal,
} from "./types";

// The editor's document Server Actions (spec 04, section 5, step 4; section 6). Each one parses its
// input, reads the editor session again and calls Magento with it, which checks the session, the admin
// and the permission once more. The entity comes from the editor's URL; Magento decides whether the
// session's admin may act on it. A session Magento no longer accepts clears the cookie.

// Magento caps a tree at 2 MiB (spec 04, section 3.3); a string of more characters is more bytes too.
const MAX_TREE_LENGTH = 2 * 1024 * 1024;
const MAX_NOTE_LENGTH = 255;

const Entity = z.strictObject({
  type: z.enum(["cms-page", "cms-block"]),
  id: z.number().int().positive().max(2_147_483_647),
});
const Lock = z.number().int().nonnegative().max(2_147_483_647);

const SaveDraftInput = Entity.extend({
  json: z.string().min(2).max(MAX_TREE_LENGTH),
  lockVersion: Lock,
  schemaVersion: z.number().int().min(1).max(65_535),
});
const PublishInput = Entity.extend({
  lockVersion: Lock,
  note: z.string().max(MAX_NOTE_LENGTH).optional(),
  acceptWarnings: z.boolean(),
});
const LockInput = Entity.extend({ lockVersion: Lock });
const RevisionsInput = Entity.extend({ page: z.number().int().positive().max(10_000) });
const RevisionInput = Entity.extend({ revision: z.number().int().positive().max(2_147_483_647) });
const RestoreInput = Entity.extend({
  revision: z.number().int().positive().max(2_147_483_647),
  lockVersion: Lock,
});

const REJECTED: EditorFailure = { ok: false, reason: "rejected" };
const FAILED: EditorFailure = { ok: false, reason: "failed" };

/**
 * Runs `call` with the editor session of this request, in its store. With no session, or one for
 * another store, or one Magento refuses as expired, the cookie is cleared and the answer is `expired`.
 */
async function withSession<O extends { readonly ok: boolean }>(
  call: (store: StoreContext, token: string) => Promise<O>,
): Promise<O | EditorFailure> {
  const [session, store] = await Promise.all([readEditorSession(), requestStore()]);
  const outcome: O | EditorFailure =
    session && session.store === store.code
      ? await call(store, session.token)
      : { ok: false, reason: "expired" };
  if (!outcome.ok && "reason" in outcome && outcome.reason === "expired") {
    await clearEditorSession();
  }
  return outcome;
}

function failed(action: string, error: unknown): EditorFailure {
  console.error("editor: the action failed", { action, error: String(error) });
  return FAILED;
}

/**
 * Saves the draft, then reads whether Magento kept it: a draft equal to the published tree is stored as
 * none (D-081), and then there is nothing to publish. If that read fails, the draft counts as kept.
 */
export async function saveDraft(
  input: unknown,
): Promise<
  EditorOutcome<{ lockVersion: number; savedAt: string; hasUnpublishedChanges: boolean }>
> {
  const parsed = SaveDraftInput.safeParse(input);
  if (!parsed.success) return REJECTED;
  const { json, lockVersion, schemaVersion, ...entity } = parsed.data;
  try {
    return await withSession(async (store, token) => {
      const saved = await saveEditorDraft(store, token, entity, {
        json,
        lockVersion,
        schemaVersion,
      });
      if (!saved.ok) return saved;
      const after = await fetchEditorDocument(store, token, entity);
      return { ...saved, hasUnpublishedChanges: !after.ok || after.document.hasUnpublishedChanges };
    });
  } catch (error) {
    unstable_rethrow(error);
    return failed("saveDraft", error);
  }
}

/**
 * Publishes Magento's draft after checking it (spec 04, section 6): Magento's draft is read again, its
 * lock version must be the editor's, and there must be one (`nothingToPublish`). A block the live renderer would drop stops the publish
 * (`invalid`); a product or category Magento does not show is a warning (`warnings`) until the editor
 * publishes again with `acceptWarnings`.
 */
export async function publishDraft(
  input: unknown,
): Promise<
  EditorOutcome<{ revision: number; publishedAt: string; lockVersion: number }> | PublishRefusal
> {
  const parsed = PublishInput.safeParse(input);
  if (!parsed.success) return REJECTED;
  const { lockVersion, note, acceptWarnings, ...entity } = parsed.data;
  try {
    return await withSession(
      async (
        store,
        token,
      ): Promise<
        | EditorOutcome<{ revision: number; publishedAt: string; lockVersion: number }>
        | PublishRefusal
      > => {
        const current = await fetchEditorDocument(store, token, entity);
        if (!current.ok) return current;
        const { document } = current;
        if (document.lockVersion !== lockVersion) {
          return { ok: false, reason: "conflict", lockVersion: document.lockVersion };
        }
        // Magento would refuse it as a 400; answered here so the editor can say why.
        if (!document.hasUnpublishedChanges) return { ok: false, reason: "nothingToPublish" };
        const check = checkTree(document.json, document.schemaVersion);
        if (check.errors.length > 0)
          return { ok: false, reason: "invalid", problems: check.errors };
        if (!acceptWarnings) {
          const warnings = await referenceWarnings(store, check);
          if (warnings.length > 0) return { ok: false, reason: "warnings", warnings };
        }
        return publishEditorDraft(store, token, entity, { lockVersion, note });
      },
    );
  } catch (error) {
    unstable_rethrow(error);
    return failed("publishDraft", error);
  }
}

export async function discardDraft(
  input: unknown,
): Promise<EditorOutcome<{ document: EditorDocument }>> {
  const parsed = LockInput.safeParse(input);
  if (!parsed.success) return REJECTED;
  const { lockVersion, ...entity } = parsed.data;
  try {
    return await withSession((store, token) =>
      discardEditorDraft(store, token, entity, lockVersion),
    );
  } catch (error) {
    unstable_rethrow(error);
    return failed("discardDraft", error);
  }
}

export async function listRevisions(
  input: unknown,
): Promise<EditorOutcome<{ revisions: EditorRevisionPage }>> {
  const parsed = RevisionsInput.safeParse(input);
  if (!parsed.success) return REJECTED;
  const { page, ...entity } = parsed.data;
  try {
    return await withSession((store, token) => fetchEditorRevisions(store, token, entity, page));
  } catch (error) {
    unstable_rethrow(error);
    return failed("listRevisions", error);
  }
}

/** One revision's tree, for the revision preview. */
export async function readRevision(
  input: unknown,
): Promise<EditorOutcome<{ revision: EditorRevisionTree }>> {
  const parsed = RevisionInput.safeParse(input);
  if (!parsed.success) return REJECTED;
  const { revision, ...entity } = parsed.data;
  try {
    return await withSession((store, token) => fetchEditorRevision(store, token, entity, revision));
  } catch (error) {
    unstable_rethrow(error);
    return failed("readRevision", error);
  }
}

export async function restoreRevision(
  input: unknown,
): Promise<EditorOutcome<{ document: EditorDocument }>> {
  const parsed = RestoreInput.safeParse(input);
  if (!parsed.success) return REJECTED;
  const { revision, lockVersion, ...entity } = parsed.data;
  try {
    return await withSession((store, token) =>
      restoreEditorRevision(store, token, entity, revision, lockVersion),
    );
  } catch (error) {
    unstable_rethrow(error);
    return failed("restoreRevision", error);
  }
}

/**
 * Ends the session at Magento and clears the cookie. The editor is closed either way: when Magento
 * cannot be told (logged), its session runs out by itself, and its token was only in the cookie.
 */
export async function closeSession(): Promise<EditorOutcome<object>> {
  try {
    const [session, store] = await Promise.all([readEditorSession(), requestStore()]);
    if (session && session.store === store.code) await closeEditorSession(store, session.token);
    await clearEditorSession();
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    return failed("closeSession", error);
  }
}
