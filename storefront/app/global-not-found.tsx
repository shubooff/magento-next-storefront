import "./styles/tokens.css";

import type { Metadata } from "next";

import { fontVariables } from "@/app/styles/fonts";
import { CartProvider } from "@/components/cart/cart-provider";
import { LocaleProvider } from "@/components/shell/locale-provider";
import { NotFoundView } from "@/components/shell/not-found-view";
import { ShopFrame } from "@/components/shell/shop-frame";
import { cartSummary } from "@/lib/cart/summary";
import { env } from "@/lib/config/env";
import { clientMessages, translator } from "@/lib/i18n/messages";
import { pageTitle } from "@/lib/seo/metadata";
import { storeFromHost } from "@/lib/store/request";
import { storeChrome } from "@/lib/store/root";

// Every unknown URL (the proxy's 404s, spec 02 section 8): a real 404, prerendered whole. It renders
// its own <html> without the layouts, so it adds the shop's header and footer itself (#232), from
// the same cached menu read as the (shop) layout, and the cart summary's provider (#238): the summary
// reads the cart cookie, started here and awaited only by the badge behind its own Suspense
// boundary, so only the badge is request-time and the page still answers 404. Outside [store] there
// is no store segment, so the default store is used.
/** Its own title: the [store] layout's metadata does not reach this page. */
export async function generateMetadata(): Promise<Metadata> {
  const chrome = await storeChrome(storeFromHost(null));
  return { title: pageTitle(chrome.seo, translator(chrome.locale)("notFound.title")) };
}

export default async function GlobalNotFound() {
  const store = storeFromHost(null);
  const chrome = await storeChrome(store);
  return (
    <html lang={chrome.locale} className={fontVariables}>
      <body>
        <div className="isolate">
          <LocaleProvider locale={chrome.locale} messages={clientMessages(chrome.locale)}>
            <CartProvider
              summary={cartSummary(store)}
              money={{ locale: chrome.locale, currency: store.currency }}
              botCheck={env.botCheck}
              categories={Promise.resolve([])}
            >
              <ShopFrame store={store} chrome={chrome}>
                <NotFoundView store={store} />
              </ShopFrame>
            </CartProvider>
          </LocaleProvider>
        </div>
      </body>
    </html>
  );
}
