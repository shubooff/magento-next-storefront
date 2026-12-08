import { connection } from "next/server";
import type { NextRequest } from "next/server";

import { fetchEditorSession } from "@/lib/cms/editor";
import type { EditorEntryRefusal } from "@/lib/cms/editor";
import { env } from "@/lib/config/env";
import { requestStore } from "@/lib/session/context";
import { writeEditorSession } from "@/lib/session/cookies";
import { en } from "@/messages/en";

// The editor's entry (spec 04, section 5, steps 2 and 3): Magento admin's "Edit visually" lands here with a
// one-time code, which becomes the `sf_editor` cookie; the browser then goes on to the editor.

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

const REFUSALS: Record<EditorEntryRefusal | "invalid", [number, string]> = {
  invalid: [400, en.editor.invalidLink],
  used: [401, en.editor.used],
  forbidden: [403, en.editor.forbidden],
  gone: [404, en.editor.gone],
  wrongStore: [400, en.editor.wrongStore],
  failed: [502, en.editor.failed],
};

function refusal(reason: keyof typeof REFUSALS): Response {
  const [status, text] = REFUSALS[reason];
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${en.editor.entryTitle}</title></head><body><main data-template="editor-entry" data-reason="${reason}"><h1>${en.editor.entryTitle}</h1><p>${text}</p></main></body></html>`;
  return new Response(html, {
    status,
    headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" },
  });
}

export async function GET(request: NextRequest): Promise<Response> {
  // Never prerendered: a build without the editor's variables must not bake its 404 in.
  await connection();
  if (!env.editorHmacSecret || !env.magentoOrigin) {
    return new Response(null, { status: 404, headers: NO_STORE });
  }
  const code = request.nextUrl.searchParams.get("code") ?? "";
  if (!/^[0-9a-f]{64}$/.test(code)) return refusal("invalid");

  const result = await fetchEditorSession(await requestStore(), code);
  if (!result.ok) return refusal(result.reason);
  const { entry } = result;

  await writeEditorSession({
    token: entry.token,
    expiresAt: entry.expiresAt,
    store: entry.store,
    permissions: entry.permissions,
  });
  // Relative, so the browser stays on the host it used: under `next start` request.url carries the
  // server's own host, not the browser's, and the cookie would be on the other one (P0-6).
  return new Response(null, {
    status: 303,
    headers: { ...NO_STORE, Location: `/editor/${entry.entity.type}/${entry.entity.id}` },
  });
}
