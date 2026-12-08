// A primitive's variants picked from a class map by hand, not with cva (D-120).
const VARIANTS = {
  default: "bg-primary text-primary-foreground",
  outline: "border border-border text-foreground",
};

export function badgeClasses(variant: keyof typeof VARIANTS) {
  return `inline-flex px-2 ${VARIANTS[variant]}`;
}
