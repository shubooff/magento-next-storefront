import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { brandHref } from "@/blocks/BrandStrip/server";
import type { EditorFrame } from "@/blocks/shared/preview.editor";
import { blockPlace } from "@/components/editor/block-place";
import { EditorWorkspace } from "@/components/editor/editor-workspace";
import type { EditorLoadProblem } from "@/components/editor/editor-workspace";
import { buttonVariants } from "@/components/ui/button-variants";
import { Placeholder } from "@/components/ui/placeholder";
import { CMS_PAGE_MAIN } from "@/components/cms/layout";
import { getBrands } from "@/lib/catalog/server";
import { fetchEditorDocument } from "@/lib/cms/document";
import { env } from "@/lib/config/env";
import { editorEntity } from "@/lib/cms/entity";
import { slotOf } from "@/lib/cms/slots";
import type { EditorDocument } from "@/lib/cms/types";
import { readEditorSession } from "@/lib/session/cookies";
import { storeFromRootParams } from "@/lib/store/root";
import { getStoreConfig } from "@/lib/store/server";
import { en } from "@/messages/en";

// The editor (spec 04, section 6). The frame is the static shell; everything that needs the session
// is rendered at request time, inside Suspense, by the hole below. The proxy answers 404 without the
// `sf_editor` cookie; the hole checks the session itself.

type EditorProps = PageProps<"/[store]/editor/[type]/[id]">;

async function Editor({ params }: Pick<EditorProps, "params">) {
  const { type, id } = await params;
  const entity = editorEntity(type, id);
  if (!entity) notFound();
  // Never in a prerender: the background render of a new URL and a runtime prefetch can read cookies,
  // but would cut off the uncached document read below.
  await connection();
  const [session, store] = await Promise.all([readEditorSession(), storeFromRootParams()]);
  // Only the canvas's previews use it: without it they format money in English.
  const [config, brands] = await Promise.all([
    getStoreConfig(store).catch(() => null),
    getBrands(store).catch(() => []),
  ]);

  let document: EditorDocument | null = null;
  let problem: EditorLoadProblem | null = null;
  if (!session || session.store !== store.code) {
    problem = "expired";
  } else {
    const outcome = await fetchEditorDocument(store, session.token, entity);
    if (outcome.ok) document = outcome.document;
    else if (outcome.reason === "notFound") notFound();
    // A session Magento no longer accepts: the cookie is cleared by the next action, not here (a page
    // cannot set cookies); the proxy lets the page through until then.
    else problem = outcome.reason === "conflict" ? "failed" : outcome.reason;
  }
  return (
    <EditorWorkspace
      entity={entity}
      document={document}
      problem={problem}
      permissions={session?.permissions ?? []}
      metadata={{
        mediaOrigin: env.magentoMediaOrigin,
        money: { locale: config?.locale ?? "en-US", currency: config?.currency ?? store.currency },
        brands: brands.map((brand) => ({ label: brand.label, href: brandHref(brand) })),
        slot: document?.type === "cms-block" ? slotOf(document.identifier) : null,
        frame: canvasFrame(document, config?.homePage ?? null),
      }}
    />
  );
}

/** The page the content sits in on the shop, for the canvas's frame (#329). */
function canvasFrame(document: EditorDocument | null, homePage: string | null): EditorFrame {
  if (document?.type !== "cms-page") {
    const area = document && slotOf(document.identifier);
    if (area) return { kind: "area", area };
    return blockPlace(document?.usedOn ?? []) ?? { kind: "block" };
  }
  if (document.identifier === homePage) return { kind: "home", heading: document.heading };
  return {
    kind: "page",
    title: document.title,
    heading: document.heading,
    description: document.description,
  };
}

/**
 * Puck's header row, then the canvas, while the document loads (D-123): the title and the header's
 * buttons as placeholders, and a page in the canvas with its heading and first lines.
 */
function EditorSkeleton() {
  return (
    <div data-slot="editor-skeleton" aria-busy="true" className="flex min-h-0 flex-1 flex-col">
      <span className="sr-only">{en.editor.loading}</span>
      <div className="flex h-14 shrink-0 items-center gap-4 border-b px-4">
        <p className="text-base font-semibold">
          <Placeholder chars={24} />
        </p>
        <span className="ml-auto flex gap-2">
          {[10, 8, 9].map((chars, index) => (
            <span key={index} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Placeholder chars={chars} />
            </span>
          ))}
        </span>
      </div>
      <div className="m-4 min-h-0 flex-1 border bg-background">
        <div className={CMS_PAGE_MAIN}>
          <div className="heading text-[32px] leading-[38px] md:text-[44px] md:leading-[48px]">
            <Placeholder chars={18} />
          </div>
          <p>
            <Placeholder chars={40} lines={3} />
          </p>
        </div>
      </div>
    </div>
  );
}

// The editor takes the window (#328): one header row (Puck's), then the canvas. The page's heading is
// for screen readers; the document's title is Puck's header title.
export default function EditorPage({ params }: EditorProps) {
  return (
    <main data-template="editor" className="flex h-dvh flex-col overflow-hidden">
      <h1 className="sr-only">{en.editor.title}</h1>
      <Suspense fallback={<EditorSkeleton />}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}
