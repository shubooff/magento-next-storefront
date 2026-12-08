import { SessionRepair } from "@/components/account/session-repair";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/components/ui/link";
import type { Translate } from "@/lib/i18n/messages";

/**
 * An account page's hole when it read no session, or Magento refused its token (spec 05, section 3,
 * Expiry): the cookie is cleared by `repairSession`, and the visitor signs in again, back to `next`.
 */
export function SignedOut({ t, next }: { t: Translate; next: string }) {
  return (
    <div data-slot="account-signed-out" className="flex flex-col items-start gap-4">
      <SessionRepair />
      <p className="m-0">{t("account.sessionEnded")}</p>
      <Link
        href={`/sign-in?next=${encodeURIComponent(next)}`}
        prefetch="hover"
        className={buttonVariants({ size: "lg" })}
      >
        {t("account.signIn")}
      </Link>
    </div>
  );
}
