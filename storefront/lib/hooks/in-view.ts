import { useEffect, useState, useSyncExternalStore } from "react";
import type { RefObject } from "react";

const subscribeVisibility = (onChange: () => void) => {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
};

const tabVisible = () => !document.hidden;
const serverVisible = () => true;

/**
 * Whether the element is on screen and its tab is visible (spec 00 section 3.1, #346; D-122): an
 * IntersectionObserver on the element and the document's `visibilitychange`. `initial` is the
 * answer before the observer's first report (and on the server): true for motion that runs until
 * shown to be away (the brand strip), false for what starts only once seen (the Hero's video).
 */
export function useInView(
  ref: RefObject<Element | null>,
  { initial = false }: { initial?: boolean } = {},
): boolean {
  const [intersecting, setIntersecting] = useState(initial);
  const visible = useSyncExternalStore(subscribeVisibility, tabVisible, serverVisible);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      setIntersecting(entry?.isIntersecting ?? initial);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, initial]);
  return intersecting && visible;
}
