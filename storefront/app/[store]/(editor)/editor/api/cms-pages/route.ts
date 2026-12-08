import type { NextRequest } from "next/server";

import { editorApiError, editorApiJson, editorApiSession } from "@/lib/cms/editor-api";
import { fetchCmsPage } from "@/lib/cms/operations";
import { MagentoGraphQLError } from "@/lib/magento/magento";
import { NotFoundError } from "@/lib/magento/not-found";

// The link field's CMS page check (spec 04, section 4.5): `?identifier=<URL key>` answers the page's
// ID and title when this store has it, so the link stores the ID and survives a changed URL key. A
// page without a published tree answers `notShown`: the shop answers 404 for it (D-114).
// Magento answers an unknown URL key with a `graphql-no-such-entity` error and a null page.

const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9_./-]{0,99}$/;

export async function GET(request: NextRequest): Promise<Response> {
  const session = await editorApiSession();
  if (!session) return editorApiError("expired");
  const identifier = (request.nextUrl.searchParams.get("identifier") ?? "")
    .trim()
    .replace(/^\/+/, "");
  if (!IDENTIFIER.test(identifier)) return editorApiError("invalid");
  try {
    const page = await fetchCmsPage(session.store, identifier);
    if (page.id === null) return editorApiError("notFound");
    if (!page.content) return editorApiError("notShown");
    return editorApiJson({ id: page.id, identifier: page.identifier, title: page.title });
  } catch (error) {
    if (
      error instanceof NotFoundError ||
      (error instanceof MagentoGraphQLError &&
        error.errors.length > 0 &&
        error.errors.every((e) => e.category === "graphql-no-such-entity"))
    ) {
      return editorApiError("notFound");
    }
    console.error("editor api: CMS page check failed", { error: String(error) });
    return editorApiError("failed");
  }
}
