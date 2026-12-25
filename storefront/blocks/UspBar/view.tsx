import { CheckIcon, LockIcon, MessageCircleIcon, RotateCcwIcon, TruckIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { UspBarProps } from "@/blocks/UspBar/schema";
import { cn } from "cn";

import type { BlockPlacement } from "@/blocks/shared/placement";
import { BLOCK_COLUMN } from "@/blocks/shared/styles";

// The design system's icons (lucide's paths): `check` is its plain check mark.
const ICONS: Readonly<Record<UspBarProps["items"][number]["icon"], LucideIcon>> = {
  check: CheckIcon,
  truck: TruckIcon,
  return: RotateCcwIcon,
  lock: LockIcon,
  chat: MessageCircleIcon,
};

/** The promises in a hairline grid under a hairline: one column on phones, a row from md. */
export function UspBarView({
  items: stored,
  label,
  placement,
}: {
  items: UspBarProps["items"];
  label: string;
  placement?: BlockPlacement;
}) {
  const items = stored.filter((item) => item.text.trim() !== "");
  if (items.length === 0) return null;
  return (
    <section
      data-block="usp-bar"
      data-band=""
      id={placement?.id}
      data-width={placement?.width}
      aria-label={label}
      className={cn(placement?.className, "border-b")}
    >
      <div className={BLOCK_COLUMN}>
        <ul className="grid border-l md:auto-cols-fr md:grid-flow-col">
          {items.map((item, index) => {
            const Icon = ICONS[item.icon];
            return (
              <li
                key={index}
                className="flex items-center gap-2 border-r px-4 py-3 text-[13px] leading-[18px]"
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span>{item.text}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
