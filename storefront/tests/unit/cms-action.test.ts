import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  closeSession,
  discardDraft,
  listRevisions,
  publishDraft,
  readRevision,
  restoreRevision,
  saveDraft,
} from "@/lib/cms/action";
import { signEditorRequest } from "@/lib/magento/editor-rest";
import { readEditorSession, writeEditorSession } from "@/lib/session/cookies";

// The editor's document Server Actions (spec 04, sections 5 and 6), against a stubbed Magento.

type Options = Record<string, unknown>;
const jar = vi.hoisted(() => new Map<string, { value: string; options?: Options }>());
const host = vi.hoisted(() => ({ value: "shop.test:3000" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const entry = jar.get(name);
      return entry?.value ? { name, value: entry.value } : undefined;
    },
    set: (name: string, value: string, options?: Options) => jar.set(name, { value, options }),
  }),
  headers: async () => new Headers({ host: host.value }),
}));

const TOKEN = "d".repeat(64);
const SECRET = "e".repeat(64);
const NOW = Date.UTC(2026, 10, 22, 12);
const PAGE = { type: "cms-page", id: 42 } as const;
const TREE = '{"root":{"props":{}},"content":[]}';
const DOCUMENT = {
  type: "cms-page",
  id: 42,
  title: "About",
  identifier: "about",
  is_active: true,
  json: TREE,
  schema_version: 1,
  lock_version: 4,
  has_unpublished_changes: false,
  published_revision: 2,
  published_at: "2026-11-22T10:00:00Z",
};

type Call = { url: URL; method: string; headers: Record<string, string>; body: string };
const calls: Call[] = [];
let answer: (call: Call) => Response;

async function signIn(store = "default") {
  await writeEditorSession({
    token: TOKEN,
    expiresAt: NOW / 1000 + 3600,
    store,
    permissions: ["cms-page:edit", "cms-page:publish"],
  });
}

beforeEach(async () => {
  jar.clear();
  calls.length = 0;
  host.value = "shop.test:3000";
  // A draft save, then the document read that tells whether Magento kept the draft.
  answer = (call) =>
    call.method === "GET"
      ? Response.json({ ...DOCUMENT, lock_version: 5 })
      : Response.json({ lock_version: 5, saved_at: "2026-11-22T12:00:00Z" });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("VERCEL_TARGET_ENV", undefined);
  vi.stubEnv("CI", undefined);
  vi.stubEnv("STOREFRONT_ORIGIN", "http://shop.test:3000");
  vi.stubEnv("STORE_CURRENCY", "USD");
  vi.stubEnv("SESSION_SEAL_SECRET", "s".repeat(40));
  vi.stubEnv("MAGENTO_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("ORIGIN_SECRET", "a".repeat(64));
  vi.stubEnv("EDITOR_HMAC_SECRET", SECRET);
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    calls.push({
      url: new URL(url),
      method: String(init.method),
      headers: init.headers as Record<string, string>,
      body: init.body === undefined ? "" : String(init.body),
    });
    return answer(calls[calls.length - 1]);
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  await signIn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const cookieCleared = () => jar.get("sf_editor")?.value === "";

describe("saveDraft", () => {
  it("sends the draft signed, with the session, in the request's store", async () => {
    const outcome = await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 });
    expect(outcome).toEqual({
      ok: true,
      lockVersion: 5,
      savedAt: "2026-11-22T12:00:00Z",
      hasUnpublishedChanges: false,
    });
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      "PUT /rest/default/V1/shubo-content/document/cms-page/42/draft",
      "GET /rest/default/V1/shubo-content/document/cms-page/42",
    ]);
    const [call] = calls;
    expect(call.method).toBe("PUT");
    expect(call.url.href).toBe(
      "http://api.shop.test:8180/rest/default/V1/shubo-content/document/cms-page/42/draft",
    );
    expect(JSON.parse(call.body)).toEqual({ json: TREE, lock_version: 4, schema_version: 1 });
    expect(call.headers["X-Shubo-Editor-Session"]).toBe(TOKEN);
    const timestamp = call.headers["X-Shubo-Timestamp"];
    expect(timestamp).toBe(String(NOW / 1000));
    expect(call.headers["X-Shubo-Signature"]).toBe(
      signEditorRequest(SECRET, timestamp, "PUT", call.url.pathname, call.body),
    );
  });

  it("reports a kept draft, and counts the draft as kept when the read fails", async () => {
    const input = { ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 };
    const saved = Response.json({ lock_version: 5, saved_at: "2026-11-22T12:00:00Z" });
    answer = (call) =>
      call.method === "GET"
        ? Response.json({ ...DOCUMENT, lock_version: 5, has_unpublished_changes: true })
        : saved.clone();
    expect(await saveDraft(input)).toMatchObject({ ok: true, hasUnpublishedChanges: true });
    answer = (call) =>
      call.method === "GET" ? new Response("down", { status: 503 }) : saved.clone();
    expect(await saveDraft(input)).toMatchObject({ ok: true, hasUnpublishedChanges: true });
  });

  it.each([
    ["an extra key", { ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1, extra: 1 }],
    ["another type", { type: "product", id: 1, json: TREE, lockVersion: 0, schemaVersion: 1 }],
    ["a string ID", { type: "cms-page", id: "42", json: TREE, lockVersion: 0, schemaVersion: 1 }],
    ["a negative lock", { ...PAGE, json: TREE, lockVersion: -1, schemaVersion: 1 }],
    ["schema version 0", { ...PAGE, json: TREE, lockVersion: 0, schemaVersion: 0 }],
    [
      "a tree over 2 MiB",
      { ...PAGE, json: "x".repeat(2 ** 21 + 1), lockVersion: 0, schemaVersion: 1 },
    ],
    ["no object", "x"],
  ])("refuses %s without calling Magento", async (_, input) => {
    expect(await saveDraft(input)).toEqual({ ok: false, reason: "rejected" });
    expect(calls).toHaveLength(0);
  });

  it("answers expired and clears the cookie when Magento ends the session", async () => {
    answer = () => Response.json({ message: "The editor session has expired." }, { status: 401 });
    const outcome = await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 });
    expect(outcome).toEqual({ ok: false, reason: "expired" });
    expect(cookieCleared()).toBe(true);
    expect(jar.get("sf_editor")?.options).toMatchObject({ path: "/editor", maxAge: 0 });
  });

  it("answers expired without calling Magento when there is no session", async () => {
    jar.clear();
    const outcome = await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 });
    expect(outcome).toEqual({ ok: false, reason: "expired" });
    expect(calls).toHaveLength(0);
  });

  it("does not use a session of another store", async () => {
    jar.clear();
    await signIn("other");
    const outcome = await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 });
    expect(outcome).toEqual({ ok: false, reason: "expired" });
    expect(calls).toHaveLength(0);
    expect(cookieCleared()).toBe(true);
  });

  it("answers a conflict with Magento's current lock version", async () => {
    answer = () =>
      Response.json(
        { message: "Changed by another save.", parameters: { lock_version: 7 } },
        { status: 409 },
      );
    const outcome = await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 });
    expect(outcome).toEqual({ ok: false, reason: "conflict", lockVersion: 7 });
    expect(await readEditorSession()).not.toBeNull();
  });

  it.each([
    [403, "forbidden"],
    [404, "notFound"],
    [400, "rejected"],
    [500, "failed"],
  ] as const)("keeps the cookie on %i (%s)", async (status, reason) => {
    answer = () => Response.json({ message: "No." }, { status });
    const outcome = await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 });
    expect(outcome).toEqual({ ok: false, reason });
    expect(await readEditorSession()).not.toBeNull();
  });

  it("logs a rejected signature at error level (spec 04, section 5, step 5)", async () => {
    answer = () =>
      Response.json({ message: "The request signature was rejected." }, { status: 400 });
    await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 });
    expect(console.error).toHaveBeenCalledWith(
      "editor: Magento refused the call",
      expect.objectContaining({ message: "The request signature was rejected." }),
    );
  });

  it("answers failed when no answer arrives, or an unexpected one", async () => {
    answer = () => {
      throw new TypeError("fetch failed");
    };
    expect(await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 })).toEqual({
      ok: false,
      reason: "failed",
    });
    answer = () => Response.json({ lock_version: "5" });
    expect(await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 })).toEqual({
      ok: false,
      reason: "failed",
    });
  });

  it("answers failed when the editor is not configured", async () => {
    vi.stubEnv("EDITOR_HMAC_SECRET", "");
    expect(await saveDraft({ ...PAGE, json: TREE, lockVersion: 4, schemaVersion: 1 })).toEqual({
      ok: false,
      reason: "failed",
    });
    expect(calls).toHaveLength(0);
  });
});

describe("the other document actions", () => {
  it("reads Magento's draft, checks it, then publishes with the lock version and a note", async () => {
    answer = (call) =>
      call.method === "GET"
        ? Response.json({ ...DOCUMENT, has_unpublished_changes: true })
        : Response.json({ revision: 3, published_at: "2026-11-22T12:00:00Z", lock_version: 4 });
    const outcome = await publishDraft({
      ...PAGE,
      lockVersion: 4,
      note: "Spring",
      acceptWarnings: false,
    });
    expect(outcome).toEqual({
      ok: true,
      revision: 3,
      publishedAt: "2026-11-22T12:00:00Z",
      lockVersion: 4,
    });
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      "GET /rest/default/V1/shubo-content/document/cms-page/42",
      "POST /rest/default/V1/shubo-content/document/cms-page/42/publish",
    ]);
    expect(JSON.parse(calls[1].body)).toEqual({ lock_version: 4, note: "Spring" });

    await publishDraft({ ...PAGE, lockVersion: 4, acceptWarnings: false });
    expect(JSON.parse(calls[3].body)).toEqual({ lock_version: 4 });
  });

  it("answers a conflict, without publishing, when Magento's draft is newer", async () => {
    answer = () => Response.json({ ...DOCUMENT, lock_version: 6 });
    expect(await publishDraft({ ...PAGE, lockVersion: 4, acceptWarnings: true })).toEqual({
      ok: false,
      reason: "conflict",
      lockVersion: 6,
    });
    expect(calls).toHaveLength(1);
  });

  it("answers nothingToPublish, without publishing, when Magento holds no draft", async () => {
    answer = () => Response.json({ ...DOCUMENT, has_unpublished_changes: false });
    expect(await publishDraft({ ...PAGE, lockVersion: 4, acceptWarnings: true })).toEqual({
      ok: false,
      reason: "nothingToPublish",
    });
    expect(calls).toHaveLength(1);
  });

  it("refuses to publish a draft with a block the renderer would drop", async () => {
    const tree = JSON.stringify({
      root: { props: {} },
      content: [
        { type: "Hero", props: { id: "hero-1", title: "Fine", subtitle: "" } },
        { type: "Retired", props: { id: "old-1" } },
        { type: "Hero", props: { id: "hero-2", title: 7 } },
      ],
    });
    answer = () => Response.json({ ...DOCUMENT, json: tree, has_unpublished_changes: true });
    expect(await publishDraft({ ...PAGE, lockVersion: 4, acceptWarnings: true })).toEqual({
      ok: false,
      reason: "invalid",
      problems: [
        { kind: "unknown", block: "old-1", type: "Retired" },
        { kind: "invalid", block: "hero-2", type: "Hero" },
      ],
    });
    expect(calls).toHaveLength(1);
  });

  it("discards and answers the document, with Magento's missing fields as null", async () => {
    answer = () =>
      Response.json({ ...DOCUMENT, published_revision: undefined, published_at: undefined });
    const outcome = await discardDraft({ ...PAGE, lockVersion: 4 });
    expect(outcome).toEqual({
      ok: true,
      document: {
        type: "cms-page",
        id: 42,
        title: "About",
        identifier: "about",
        isActive: true,
        heading: null,
        description: null,
        usedOn: [],
        json: TREE,
        schemaVersion: 1,
        lockVersion: 4,
        hasUnpublishedChanges: false,
        draftUpdatedAt: null,
        publishedRevision: null,
        publishedAt: null,
      },
    });
    expect(calls[0].url.pathname).toBe(
      "/rest/default/V1/shubo-content/document/cms-page/42/discard-draft",
    );
  });

  it("reads a page's content heading and meta description from Magento's document (P3-10, #365)", async () => {
    answer = () =>
      Response.json({
        ...DOCUMENT,
        is_active: false,
        content_heading: "Winter sale",
        meta_description: "Until the end of January.",
      });
    const outcome = await discardDraft({ ...PAGE, lockVersion: 4 });
    expect(outcome).toMatchObject({
      ok: true,
      document: {
        isActive: false,
        heading: "Winter sale",
        description: "Until the end of January.",
      },
    });
  });

  it("lists a page of revisions, signing the query", async () => {
    answer = () =>
      Response.json({
        items: [
          {
            revision: 2,
            schema_version: 1,
            created_at: "2026-11-22T10:00:00Z",
            author_name: "admin",
            is_published: true,
          },
        ],
        total: 1,
        page: 2,
        page_size: 20,
      });
    const outcome = await listRevisions({ type: "cms-block", id: 7, page: 2 });
    expect(outcome).toEqual({
      ok: true,
      revisions: {
        items: [
          {
            revision: 2,
            schemaVersion: 1,
            createdAt: "2026-11-22T10:00:00Z",
            authorName: "admin",
            note: null,
            isPublished: true,
          },
        ],
        total: 1,
        page: 2,
        pageSize: 20,
      },
    });
    const [call] = calls;
    expect(call.method).toBe("GET");
    expect(call.url.pathname + call.url.search).toBe(
      "/rest/default/V1/shubo-content/document/cms-block/7/revisions?page=2",
    );
    expect(call.headers["X-Shubo-Signature"]).toBe(
      signEditorRequest(
        SECRET,
        call.headers["X-Shubo-Timestamp"],
        "GET",
        call.url.pathname + call.url.search,
        "",
      ),
    );
  });

  it("reads one revision with its tree, for the preview", async () => {
    answer = () =>
      Response.json({
        revision: 1,
        schema_version: 1,
        created_at: "2026-11-22T10:00:00Z",
        is_published: false,
        json: TREE,
      });
    expect(await readRevision({ ...PAGE, revision: 1 })).toEqual({
      ok: true,
      revision: {
        revision: 1,
        schemaVersion: 1,
        createdAt: "2026-11-22T10:00:00Z",
        authorName: null,
        note: null,
        isPublished: false,
        json: TREE,
      },
    });
    expect(calls[0].url.pathname).toBe(
      "/rest/default/V1/shubo-content/document/cms-page/42/revisions/1",
    );
  });

  it("restores a revision into the draft", async () => {
    answer = () => Response.json({ ...DOCUMENT, lock_version: 5, has_unpublished_changes: true });
    const outcome = await restoreRevision({ ...PAGE, revision: 1, lockVersion: 4 });
    expect(outcome).toMatchObject({
      ok: true,
      document: { lockVersion: 5, hasUnpublishedChanges: true },
    });
    expect(calls[0].url.pathname).toBe(
      "/rest/default/V1/shubo-content/document/cms-page/42/revisions/1/restore",
    );
    expect(JSON.parse(calls[0].body)).toEqual({ lock_version: 4 });
  });

  it.each([
    ["discardDraft", () => discardDraft({ ...PAGE })],
    ["listRevisions", () => listRevisions({ ...PAGE, page: 0 })],
    ["restoreRevision", () => restoreRevision({ ...PAGE, revision: 1, lockVersion: 1, x: 1 })],
    [
      "publishDraft",
      () => publishDraft({ ...PAGE, lockVersion: 1, note: "n".repeat(256), acceptWarnings: true }),
    ],
    ["publishDraft without acceptWarnings", () => publishDraft({ ...PAGE, lockVersion: 1 })],
    ["readRevision", () => readRevision({ ...PAGE, revision: 0 })],
  ])("%s refuses input outside its schema", async (_, run) => {
    expect(await run()).toEqual({ ok: false, reason: "rejected" });
    expect(calls).toHaveLength(0);
  });
});

describe("closeSession", () => {
  it("ends the session at Magento and clears the cookie", async () => {
    answer = () => Response.json(true);
    expect(await closeSession()).toEqual({ ok: true });
    expect(calls[0].method).toBe("DELETE");
    expect(calls[0].url.pathname).toBe("/rest/default/V1/shubo-content/editor-session");
    expect(calls[0].headers["X-Shubo-Editor-Session"]).toBe(TOKEN);
    expect(cookieCleared()).toBe(true);
  });

  it("closes the editor and clears the cookie even when Magento cannot be told", async () => {
    answer = () => new Response("down", { status: 503 });
    expect(await closeSession()).toEqual({ ok: true });
    expect(cookieCleared()).toBe(true);
  });

  it("clears the cookie without calling Magento when there is no session", async () => {
    jar.clear();
    expect(await closeSession()).toEqual({ ok: true });
    expect(calls).toHaveLength(0);
  });
});
