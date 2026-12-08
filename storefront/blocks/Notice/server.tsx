import type { NoticeProps } from "@/blocks/Notice/schema";
import { NoticeView } from "@/blocks/Notice/view";
import { resolveAction } from "@/blocks/shared/link.server";
import { storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";

export async function NoticeServer({
  puck,
  placement,
  text,
  action,
}: ServerBlockProps<NoticeProps>) {
  return (
    <NoticeView
      placement={placement}
      text={text}
      action={await resolveAction(storeOf(puck), action)}
    />
  );
}
