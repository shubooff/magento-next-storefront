import { permanentRedirect } from "next/navigation";

export default async function ProductPage() {
  permanentRedirect("/new-url");
}
