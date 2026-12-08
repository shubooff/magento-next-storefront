import { InfoIcon } from "lucide-react";

import { cn } from "cn";

import type { ResolvedAction } from "@/blocks/shared/action-link";
import { boxPlacement } from "@/blocks/shared/box-placement";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { FigureText } from "@/blocks/shared/figure-text";
import { Link } from "@/components/ui/link";

/** A notice's text and its link, inline: what the announcement bar and the delivery note show. */
export function NoticeText({ text, action }: { text: string; action: ResolvedAction | null }) {
  return (
    <>
      <FigureText text={text.trim()} />
      {action ? (
        <>
          {" "}
          <Link
            href={action.href}
            className="underline underline-offset-2 outline-none focus-visible:focus-ring"
          >
            {action.label}
          </Link>
        </>
      ) : null}
    </>
  );
}

/** A notice on a page: the text beside an information icon in a bordered box. */
export function NoticeView({
  text,
  action,
  placement,
}: {
  text: string;
  action: ResolvedAction | null;
  placement?: BlockPlacement;
}) {
  if (!text.trim() && !action) return null;
  return boxPlacement("notice", placement, ({ className, ...root }) => (
    <div {...root} className={cn(className, "flex items-start gap-2.5 rounded-md border p-3")}>
      <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p>
        <NoticeText text={text} action={action} />
      </p>
    </div>
  ));
}
