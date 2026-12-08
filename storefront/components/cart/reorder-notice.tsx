import { TriangleAlertIcon } from "lucide-react";

import type { Translate } from "@/lib/i18n/messages";

/**
 * After a reorder (P5-4, D-132) that Magento could not fully do: some of the order's items are not
 * in the cart. Drawn as the cart's attention notice, on the server: the cart route loads no script
 * for it.
 */
export async function ReorderNotice({
  searchParams,
  t,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  t: Translate;
}) {
  if ((await searchParams).reorder !== "partial") return null;
  return (
    <div
      role="status"
      data-slot="reorder-notice"
      className="flex items-start gap-2 rounded-lg bg-[color-mix(in_oklab,var(--warning)_10%,var(--background))] px-3 py-2.5 text-[13px] leading-[18px] text-warning"
    >
      <TriangleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
      <span>{t("accountPages.reorderPartial")}</span>
    </div>
  );
}
