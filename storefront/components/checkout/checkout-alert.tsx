import { CircleAlertIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "cn";

/** A line of the payment step that needs the shopper (the board `CheckoutStates-payment`). */
export function CheckoutAlert({
  tone,
  children,
  ...props
}: {
  tone: "destructive" | "warning";
  children: ReactNode;
  "data-slot"?: string;
}) {
  const Icon = tone === "warning" ? TriangleAlertIcon : CircleAlertIcon;
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2",
        tone === "warning" ? "text-warning" : "text-destructive",
      )}
      {...props}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
