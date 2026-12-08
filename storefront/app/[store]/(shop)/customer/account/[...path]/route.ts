import { connection } from "next/server";

// Magento's other account links in its e-mails (`/customer/account/` and below, spec 05 section 3):
// the account, which sends a visitor without a session to sign-in.

export async function GET(): Promise<Response> {
  await connection();
  return new Response(null, {
    status: 302,
    headers: { "Cache-Control": "no-store", Location: "/account" },
  });
}
