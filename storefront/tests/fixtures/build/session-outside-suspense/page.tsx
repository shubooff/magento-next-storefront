import { readSession } from "@/lib/session/cookies";

// Reads the session at the top of the page, outside Suspense: `next build` must fail, because the
// cookie makes the shell request-time (spec 05 section 1, principle 1; spec 00 rule 8's build half).
export default async function SessionOutsideSuspense() {
  const session = await readSession();
  return <main>{session ? "signed in" : "signed out"}</main>;
}
