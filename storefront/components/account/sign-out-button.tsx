"use client";

import { useTransition } from "react";

import { navigate } from "@/components/account/styles";
import { useTranslator } from "@/components/shell/locale-provider";
import { signOut } from "@/lib/customer/action";

/** Signs out on every device, then a hard navigation to `/signed-out` (spec 05 section 3). */
export function SignOutButton({ className }: { className: string }) {
  const t = useTranslator();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      data-slot="sign-out"
      disabled={pending}
      className={className}
      onClick={() =>
        startTransition(async () => {
          try {
            navigate((await signOut()).next);
            // Pending until the new page loads.
            await new Promise(() => {});
          } catch {
            // The request did not come back (the network dropped): nothing was signed out, and
            // the button can be pressed again once the transition ends.
          }
        })
      }
    >
      {t("account.signOut")}
    </button>
  );
}
