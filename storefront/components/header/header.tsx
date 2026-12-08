import { UserIcon } from "lucide-react";

import { cn } from "cn";

import { CartLink } from "@/components/header/cart-link";
import { MegaMenu } from "@/components/header/mega-menu";
import { MegaPromo } from "@/components/header/mega-promo";
import { MobileNav } from "@/components/header/mobile-nav";
import { SearchPalette } from "@/components/search/search-palette";
import { Hole } from "@/components/shell/hole";
import { Wordmark } from "@/components/shell/wordmark";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/components/ui/link";
import { translator } from "@/lib/i18n/messages";
import type { NavCategory } from "@/lib/catalog/types";
import { panelExtras } from "@/lib/cms/panel-extras";
import type { MenuExtra } from "@/lib/cms/types";
import type { StoreChrome } from "@/lib/store/root";

type MenuData = { navigation: Promise<NavCategory[]>; extras: Promise<MenuExtra[]> };

/** The menu's categories and, by top category, its extras from `storefront-nav-extra`. */
async function menuOf({ navigation, extras }: MenuData) {
  const [categories, all] = await Promise.all([navigation, extras]);
  const byCategory = new Map(categories.map((c) => [c.uid, panelExtras(all, c.uid)] as const));
  const extraLinks = Object.fromEntries([...byCategory].map(([uid, e]) => [uid, e.links]));
  return { categories, byCategory, extraLinks };
}

async function MobileNavigation({ shopName, ...menu }: MenuData & { shopName: string | null }) {
  const { categories, extraLinks } = await menuOf(menu);
  return (
    <MobileNav
      categories={categories}
      extraLinks={extraLinks}
      shopName={shopName}
      className="lg:hidden"
    />
  );
}

async function DesktopNavigation(menu: MenuData) {
  const { categories, byCategory, extraLinks } = await menuOf(menu);
  // The promotions are rendered here, on the server, and passed to the menu as elements.
  const promos = Object.fromEntries(
    [...byCategory].flatMap(([uid, e]) =>
      e.promo ? [[uid, <MegaPromo key={uid} promo={e.promo} />]] : [],
    ),
  );
  return (
    <MegaMenu
      categories={categories}
      extraLinks={extraLinks}
      promos={promos}
      className={DESKTOP_MENU}
    />
  );
}

const DESKTOP_MENU = "ml-6 hidden min-w-0 flex-1 lg:block";

/**
 * The shop's header ("Shell · header", spec 03 section 2; spec 11, DS-6): part of the static shell.
 * The page frame's gutter (32 px, 16 px on phones), 60 px tall with a hairline under it; the menu
 * button (phones), the shop's name, the menu (desktop), then search, account (desktop) and the cart.
 * The menu is a cached read in its own holes, so Magento failing degrades only the menu; the cart
 * count is the only request-time part. No customer name: a generic account link.
 */
export function Header({
  navigation,
  extras,
  chrome,
}: {
  navigation: Promise<NavCategory[]>;
  extras: Promise<MenuExtra[]>;
  chrome: StoreChrome;
}) {
  const t = translator(chrome.locale);
  return (
    <header className="border-b" data-slot="header">
      <div className="mx-auto flex min-h-15 max-w-360 items-center gap-2 px-4 md:px-8">
        {/* Two holes on one read: each shows its failure only where it is shown, so a failed
            menu gives one error box at any width. Both keep the 60 px row: on phones the box is
            the compact one (an icon and the retry, beside the wordmark and icons); from lg the
            message fits on one line beside the wordmark (shell-variants.spec.ts measures both). */}
        <Hole
          fallback={
            <MobileNav categories={null} extraLinks={{}} shopName={null} className="lg:hidden" />
          }
          errorClassName="lg:hidden"
          compactError
        >
          <MobileNavigation navigation={navigation} extras={extras} shopName={chrome.name} />
        </Hole>
        <Link
          href="/"
          aria-label={chrome.name ? t("header.homeLink", { name: chrome.name }) : undefined}
          className="max-w-[50%] min-w-0 truncate py-2 outline-none focus-visible:focus-ring"
        >
          <Wordmark>{chrome.name ?? t("header.home")}</Wordmark>
        </Link>
        <Hole
          fallback={
            <MegaMenu categories={null} extraLinks={{}} promos={{}} className={DESKTOP_MENU} />
          }
          errorClassName="ml-6 hidden flex-1 px-2 py-1 lg:flex"
        >
          <DesktopNavigation navigation={navigation} extras={extras} />
        </Hole>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <SearchPalette />
          {/* Prefetched only on hover or focus, as every link into the account area (the Link
              wrapper's rule, D-121). */}
          <Link
            href="/account"
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon" }),
              "hidden lg:inline-flex",
            )}
          >
            <UserIcon aria-hidden="true" className="size-5" />
            <span className="sr-only">{t("header.account")}</span>
          </Link>
          <CartLink />
        </div>
      </div>
    </header>
  );
}
