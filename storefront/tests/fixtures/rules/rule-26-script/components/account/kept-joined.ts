import { cn } from "cn";

// Button classes joined outside components/ui/.
export function card(wide: boolean) {
  const buttonClass = cn("px-3 py-1", wide && "w-full");
  return buttonClass;
}
