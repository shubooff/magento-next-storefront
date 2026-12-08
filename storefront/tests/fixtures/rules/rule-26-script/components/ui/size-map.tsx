// A map of single classes, picked by hand.
const SIZES = {
  sm: "h-8",
  lg: "h-11",
};

export function sizeClass(size: keyof typeof SIZES) {
  return SIZES[size];
}
