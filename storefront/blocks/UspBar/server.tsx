import { storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import type { UspBarProps } from "@/blocks/UspBar/schema";
import { UspBarView } from "@/blocks/UspBar/view";
import { translator } from "@/lib/i18n/messages";
import { getStoreConfig } from "@/lib/store/server";

/** The USP bar on the live site, its list named in the store's language. */
export async function UspBarServer({ puck, placement, items }: ServerBlockProps<UspBarProps>) {
  const config = await getStoreConfig(storeOf(puck));
  return (
    <UspBarView
      placement={placement}
      items={items}
      label={translator(config.locale)("blocks.uspBar.list")}
    />
  );
}
