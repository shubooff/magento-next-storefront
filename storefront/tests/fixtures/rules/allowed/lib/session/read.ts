import { cookies } from "next/headers";

export async function readCartCookie() {
  return (await cookies()).get("cart")?.value ?? null;
}
