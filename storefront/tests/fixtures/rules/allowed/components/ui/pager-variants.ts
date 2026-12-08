import { cva } from "class-variance-authority";

// A primitive's variants are cva's; its class map is read only inside cva() (rule 26).
const LOOKS = {
  default: "border-input bg-background",
  current: "border-foreground bg-foreground",
};

export const pagerVariants = cva("inline-flex min-h-9 px-3", {
  variants: { look: LOOKS },
  defaultVariants: { look: "default" },
});
