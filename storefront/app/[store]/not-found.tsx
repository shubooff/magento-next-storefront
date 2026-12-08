import { NotFoundMessage } from "@/components/shell/not-found-message";

// notFound() outside the (shop) group (the editor's pages), without the shop's chrome. Shop pages
// have their own, inside their layout ((shop)/not-found.tsx). Rendered into every route under
// [store] as its not-found boundary, so it reads nothing (not-found-message.tsx).
export default function NotFound() {
  return <NotFoundMessage />;
}
