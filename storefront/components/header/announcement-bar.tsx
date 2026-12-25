import { NoticeText } from "@/blocks/Notice/view";
import { Hole } from "@/components/shell/hole";
import { slotNotice } from "@/lib/cms/slots";
import type { CmsBlock } from "@/lib/cms/types";
import { translator } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";

async function Announcement({
  store,
  locale,
  block,
}: {
  store: StoreContext;
  locale: string;
  block: Promise<CmsBlock | null>;
}) {
  const notice = await slotNotice(store, await block);
  if (!notice) return null;
  return (
    // Its own landmark: the bar is outside the header, which the boards draw without it (#711).
    <section aria-label={translator(locale)("header.announcement")}>
      <div data-slot="announcement" className="border-b bg-muted">
        <div className="mx-auto flex min-h-9 max-w-360 flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-2 text-center text-xs md:px-8">
          <span>
            <NoticeText text={notice.text} action={notice.action} />
          </span>
        </div>
      </div>
    </section>
  );
}

/**
 * The announcement bar above the header ("Shell · header with announcement bar"; spec 04, section 2):
 * the CMS block `storefront-announcement`, a line of text with amounts in the figure face, in the
 * static shell. No block, or an empty one, shows no bar. A failed read shows nothing either: the bar
 * is optional, and an error box above the header would be worse than none (rule 21).
 */
export function AnnouncementBar({
  store,
  locale,
  block,
}: {
  store: StoreContext;
  locale: string;
  block: Promise<CmsBlock | null>;
}) {
  return (
    <Hole fallback={null} errorClassName="hidden">
      <Announcement store={store} locale={locale} block={block} />
    </Hole>
  );
}
