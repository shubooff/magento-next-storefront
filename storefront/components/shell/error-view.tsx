"use client";

import { useTranslator } from "@/components/shell/locale-provider";
import { STATUS_HEADING, STATUS_MAIN, STATUS_SECTION } from "@/components/shell/status-frame";
import { Link } from "@/components/ui/link";
import { buttonVariants } from "@/components/ui/button-variants";

/**
 * The message of an unexpected error, with a retry and a link home (spec 02, section 8): drawn to
 * the canvas's "Error · desktop, with a failed region" (spec 11; DS-10). In the board's "500" figure's
 * place a neutral label of the same three mono characters, hidden from assistive technology: an
 * error after streaming started is sent with status 200, so the page claims no status (owner,
 * 2026-11-22).
 */
export function ErrorMessage({ retry }: { retry: () => void }) {
  const t = useTranslator();
  return (
    <section className={STATUS_SECTION}>
      <p
        aria-hidden="true"
        data-slot="status-label"
        className="figure text-sm text-muted-foreground"
      >
        {t("error.label")}
      </p>
      <h1 className={STATUS_HEADING}>{t("error.title")}</h1>
      <p className="text-base">{t("error.body")}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonVariants({ variant: "secondary" })}
          onClick={() => retry()}
        >
          {t("error.retry")}
        </button>
        <Link href="/" className={buttonVariants({ variant: "ghost" })}>
          {t("error.home")}
        </Link>
      </div>
    </section>
  );
}

/** The page-level view of an unexpected error. Inside the (shop) layout the header and footer stay. */
export function ErrorView({ retry }: { retry: () => void }) {
  return (
    <main data-template="error" className={STATUS_MAIN}>
      <ErrorMessage retry={retry} />
    </main>
  );
}
