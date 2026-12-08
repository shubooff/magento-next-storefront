import { NotFoundMessage } from "@/components/shell/not-found-message";

// What notFound() inside a shop page renders, inside the (shop) layout, so the header and footer
// stay (#232). Unknown URLs never get here: the proxy sends them to global-not-found.tsx. Rendered
// into every shop route as its not-found boundary, so it reads nothing (not-found-message.tsx).
export default function ShopNotFound() {
  return <NotFoundMessage />;
}
