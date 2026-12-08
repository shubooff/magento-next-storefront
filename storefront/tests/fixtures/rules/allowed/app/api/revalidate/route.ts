import { revalidateTag } from "next/cache";

let tokens = 10;

export async function POST() {
  tokens -= 1;
  revalidateTag("all", "catalog");
  return Response.json({ tokens });
}
