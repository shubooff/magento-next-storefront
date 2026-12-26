import { notFound, unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import type { ReactNode } from "react";

import { serverConfig } from "@/blocks/config.server";
import { LinkListView } from "@/blocks/LinkList/view";
import { NoticeText, NoticeView } from "@/blocks/Notice/view";
import { PromoView } from "@/blocks/Promo/view";
import { CATEGORY_BLOCK } from "@/components/category/layout";
import { cmsPageSource } from "@/components/cms/cms-body";
import { CmsPageView } from "@/components/cms/cms-page";
import {
  BLOCK_FRAME,
  CMS_PAGE_MAIN,
  CMS_PAGE_WIDE,
  HOME_COLUMN,
  HOME_MAIN,
  PAGE_INSET,
} from "@/components/cms/layout";
import { BlockOnItsPage, blockPlace, PLACED_BLOCKS } from "@/components/editor/block-place";
import { AREA_BLOCKS, ShopArea } from "@/components/editor/shop-area";
import { ContactDetailsText } from "@/components/contact/contact-details";
import { HomeBlocks } from "@/components/home/home-content";
import { ShopFrame } from "@/components/shell/shop-frame";
import { Placeholder } from "@/components/ui/placeholder";
import { getNavigation } from "@/lib/catalog/server";
import { contactDetails, footerColumns, menuExtras, slotNotice, slotOf } from "@/lib/cms/slots";
import type { SlotName } from "@/lib/cms/slots";
import { fetchEditorDocument } from "@/lib/cms/document";
import { editorEntity, editorPath } from "@/lib/cms/entity";
import { CmsContent } from "@/lib/cms/render";
import { blockSource, migratedTree } from "@/lib/cms/tree";
import type { CmsBlock, EditorDocument, EditorFailure, PublishedContent } from "@/lib/cms/types";
import { translator } from "@/lib/i18n/messages";
import type { Translate } from "@/lib/i18n/messages";
import { readEditorSession } from "@/lib/session/cookies";
import { storeChrome, storeFromRootParams } from "@/lib/store/root";
import { getStoreConfig } from "@/lib/store/server";
import type { StoreContext } from "@/lib/store/request";
import { en } from "@/messages/en";

// The full-page preview (P3-10; spec 04, section 6): the saved draft of a page or block, read through
// the editor session at request time and drawn by the live renderer between the shop's header and
// footer. Its static shell is the shop's frame, the preview bar's place and a skeleton; the document
// streams into the hole below. It is in the editor's route group, so it is `noindex` and the proxy
// answers 404 without the `sf_editor` cookie. No draft mode, no cookie of its own; the shop's cart
// summary provider is absent, so the header's cart badge is empty (as on the global 404 page).

type PreviewProps = PageProps<"/[store]/editor/preview/[type]/[id]">;

type Problem = Exclude<EditorFailure["reason"], "notFound" | "conflict">;

const PROBLEMS: Record<Problem, string> = {
  expired: en.editor.ended,
  forbidden: en.editor.forbidden,
  rejected: en.editor.rejected,
  failed: en.editor.failed,
};

function PreviewBar({ document }: { document: EditorDocument }) {
  return (
    <div
      data-slot="preview-bar"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-muted px-4 py-2 text-sm"
    >
      <strong>
        {document.hasUnpublishedChanges ? en.editor.previewBar : en.editor.previewPublishedBar}
      </strong>
      <span data-slot="preview-title">{document.title}</span>
      <span data-slot="preview-state" className="text-muted-foreground">
        {document.isActive ? en.editor.active : en.editor.inactive}
        {" · "}
        {document.publishedRevision === null
          ? en.editor.neverPublished
          : document.hasUnpublishedChanges
            ? en.editor.previewDraft
            : en.editor.previewSameAsPublished}
      </span>
      {/* Into the editor is always a full page load (spec 04, section 6). */}
      <a href={editorPath(document)} className="ml-auto underline underline-offset-2">
        {en.editor.backToEditor}
      </a>
    </div>
  );
}

function PreviewSkeleton() {
  return (
    <div data-slot="preview-skeleton" aria-busy="true">
      <span className="sr-only">{en.editor.loading}</span>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-muted px-4 py-2 text-sm">
        <Placeholder chars={28} onMuted />
        <span className="ml-auto">
          <Placeholder chars={14} onMuted />
        </span>
      </div>
      <div className={CMS_PAGE_MAIN}>
        <div className="heading text-[32px] leading-[38px] md:text-[44px] md:leading-[48px]">
          <Placeholder chars={18} />
        </div>
        <p>
          <Placeholder chars={40} lines={3} />
        </p>
      </div>
    </div>
  );
}

/**
 * What the preview shows in place of a tree with no block the shop can show: whether the draft has
 * no blocks, could not be read, or holds only blocks the shop leaves out (D-099).
 */
function emptyNote(content: PublishedContent) {
  const migrated = migratedTree(content.json, content.schemaVersion, serverConfig);
  const [slot, text] = !migrated.ok
    ? ["preview-unreadable", en.editor.previewUnreadableDraft]
    : migrated.tree.content.length === 0
      ? ["preview-empty", en.editor.previewEmpty]
      : ["preview-none-shown", en.editor.previewNoneShown];
  return (
    <p data-slot={slot} className="text-muted-foreground">
      {text}
    </p>
  );
}

/** What the shop takes from a global slot's block (`lib/cms/slots.ts`), as its place shows it (#354). */
async function SlotPreview({
  area,
  document,
  store,
  t,
  empty,
}: {
  area: SlotName;
  document: EditorDocument;
  store: StoreContext;
  t: Translate;
  empty: ReactNode;
}) {
  const block: CmsBlock = {
    id: document.id,
    identifier: document.identifier,
    content: { json: document.json, schemaVersion: document.schemaVersion },
  };
  const shown = await slotContent(area, block, store, t);
  return <div className={AREA_BLOCKS[area]}>{shown ?? empty}</div>;
}

/** The slot's content; null when it would show nothing. */
async function slotContent(
  area: SlotName,
  block: CmsBlock,
  store: StoreContext,
  t: Translate,
): Promise<ReactNode> {
  switch (area) {
    case "announcement":
    case "deliveryNote": {
      const notice = await slotNotice(store, block);
      if (!notice) return null;
      return area === "announcement" ? (
        <span data-block="notice">
          <NoticeText text={notice.text} action={notice.action} />
        </span>
      ) : (
        <NoticeView text={notice.text} action={notice.action} />
      );
    }
    case "footer": {
      const columns = await footerColumns(store, block);
      if (columns.length === 0) return null;
      return columns.map((column, index) => (
        <LinkListView key={index} heading={column.heading} links={column.links} />
      ));
    }
    case "navExtra": {
      const [extras, categories] = await Promise.all([
        menuExtras(store, block),
        // Only for the headings: a failed read leaves them "All …".
        getNavigation(store).catch((error: unknown) => {
          unstable_rethrow(error);
          return null;
        }),
      ]);
      // A category that is not in the menu has no panel, so its extras show nowhere.
      const names = new Map(categories?.map(({ uid, name }) => [uid, name]));
      const shown = extras.filter(
        ({ category }) => category === null || categories === null || names.has(category),
      );
      if (shown.length === 0) return null;
      return shown.map((extra, index) => {
        if (extra.kind === "promo") {
          return (
            <div key={index}>
              <PromoView image={extra.promo.image} action={extra.promo.action} />
            </div>
          );
        }
        return (
          <LinkListView
            key={index}
            heading={t("header.allIn", {
              category: (extra.category !== null && names.get(extra.category)) || "…",
            })}
            links={extra.links}
          />
        );
      });
    }
    case "contact": {
      const details = contactDetails(block);
      return details.length > 0 ? <ContactDetailsText details={details} /> : null;
    }
  }
}

/**
 * The document as the shop would draw it: a page as its CMS page, a global
 * slot's block in its place, another on the first category or
 * product page that shows it (#354), one used nowhere in a neutral frame
 * (the store's home page is drawn above, full width).
 */
function PreviewContent({
  document,
  store,
  t,
}: {
  document: EditorDocument;
  store: StoreContext;
  t: Translate;
}) {
  const content: PublishedContent = { json: document.json, schemaVersion: document.schemaVersion };
  const empty = emptyNote(content);
  if (document.type === "cms-page") {
    return (
      <CmsPageView
        page={{
          id: document.id,
          identifier: document.identifier,
          title: document.title,
          metaTitle: null,
          heading: document.heading,
          description: document.description,
          content,
        }}
        store={store}
        t={t}
        empty={<div className={PAGE_INSET}>{empty}</div>}
        source={`draft:${cmsPageSource({ id: document.id, identifier: document.identifier })}`}
      />
    );
  }
  const area = slotOf(document.identifier);
  if (area) {
    return (
      <ShopArea area={area} t={t}>
        <SlotPreview area={area} document={document} store={store} t={t} empty={empty} />
      </ShopArea>
    );
  }
  const blocks = (
    <CmsContent
      content={content}
      source={`draft:${blockSource(document)}`}
      store={store}
      lead={false}
      empty={empty}
    />
  );
  const place = blockPlace(document.usedOn);
  return place ? (
    <BlockOnItsPage place={place}>
      {/* A category's as its page lays it out: a leading image is the banner, cropped (#788). */}
      <div className={place.kind === "category" ? CATEGORY_BLOCK : PLACED_BLOCKS}>{blocks}</div>
    </BlockOnItsPage>
  ) : (
    <div className={CMS_PAGE_MAIN}>
      <div data-slot="preview-block-frame" className={BLOCK_FRAME}>
        {blocks}
      </div>
    </div>
  );
}

async function Preview({ params, store }: Pick<PreviewProps, "params"> & { store: StoreContext }) {
  const { type, id } = await params;
  const entity = editorEntity(type, id);
  if (!entity) notFound();
  // Never in a prerender: the document is read at request time, with the session.
  await connection();
  const session = await readEditorSession();
  let problem: Problem = "expired";
  if (session && session.store === store.code) {
    const outcome = await fetchEditorDocument(store, session.token, entity);
    if (outcome.ok) {
      const document = outcome.document;
      const config = await getStoreConfig(store).catch(() => null);
      // The store's home page is drawn as `/` draws it: full width, its bands across the window (#329).
      if (document.type === "cms-page" && document.identifier === config?.homePage) {
        const content = { json: document.json, schemaVersion: document.schemaVersion };
        return (
          <>
            <PreviewBar document={document} />
            <main
              data-template="editor-preview"
              data-entity={entity.type}
              data-frame="home"
              data-bleed=""
              className={HOME_MAIN}
            >
              <HomeBlocks
                content={content}
                heading={document.heading}
                title={document.heading ?? config.name ?? document.title}
                source={`draft:${cmsPageSource({ id: document.id, identifier: document.identifier })}`}
                store={store}
                empty={<div className={HOME_COLUMN}>{emptyNote(content)}</div>}
              />
            </main>
          </>
        );
      }
      return (
        <>
          <PreviewBar document={document} />
          <main
            data-template="editor-preview"
            data-entity={entity.type}
            className={document.type === "cms-page" ? CMS_PAGE_WIDE : undefined}
          >
            <PreviewContent
              document={document}
              store={store}
              t={translator((await storeChrome(store)).locale)}
            />
          </main>
        </>
      );
    }
    if (outcome.reason === "notFound") notFound();
    problem = outcome.reason === "conflict" ? "failed" : outcome.reason;
  }
  return (
    <main data-template="editor-preview" className={CMS_PAGE_MAIN}>
      <p role="alert" data-slot="preview-problem" className="text-sm">
        {PROBLEMS[problem]}
      </p>
    </main>
  );
}

export default async function PreviewPage({ params }: PreviewProps) {
  const store = await storeFromRootParams();
  const chrome = await storeChrome(store);
  return (
    <ShopFrame store={store} chrome={chrome}>
      <Suspense fallback={<PreviewSkeleton />}>
        <Preview params={params} store={store} />
      </Suspense>
    </ShopFrame>
  );
}
