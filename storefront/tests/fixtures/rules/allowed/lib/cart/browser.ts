export const onResize = (fn: () => void) => window.addEventListener("resize", fn);

export const currentWindow = () => (typeof window === "undefined" ? null : window);
