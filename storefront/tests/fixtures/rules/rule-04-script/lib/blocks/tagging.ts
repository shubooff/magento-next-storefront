import { tagProduct } from "@/lib/cache/tags";

// A plain function a cached function runs: its loop counts for that entry.
export function tagEach(uids: readonly string[]) {
  for (const uid of uids) tagProduct({ uid });
}
