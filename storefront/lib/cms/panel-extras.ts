import type { MenuExtra, PanelExtras } from "@/lib/cms/types";

/** The extras of the panel of the top category `uid`: its own and every panel's, its own promotion first. */
export function panelExtras(extras: readonly MenuExtra[], uid: string): PanelExtras {
  const mine = extras.filter((extra) => extra.category === uid || extra.category === null);
  const links = mine.flatMap((extra) => (extra.kind === "links" ? extra.links : []));
  const promos = mine.flatMap((extra) => (extra.kind === "promo" ? [extra] : []));
  const promo = (promos.find((p) => p.category === uid) ?? promos[0])?.promo ?? null;
  return { links, promo };
}
