import { useRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { useInView } from "@/lib/hooks/in-view";
import { useMediaQuery, usePageLoaded, useSaveData } from "@/lib/hooks/media";

// The shared hooks of #346 on the server, where there is no `window`, `document` or `navigator`:
// each answers as if its condition does not hold (the brand strip's `initial` excepted), so the
// server's HTML and hydration agree.

function Probe() {
  const ref = useRef<HTMLDivElement>(null);
  const answers = [
    useMediaQuery("desktop"),
    useMediaQuery("reducedMotion"),
    useSaveData(),
    usePageLoaded(),
    useInView(ref),
    useInView(ref, { initial: true }),
  ];
  return <div ref={ref}>{answers.join(" ")}</div>;
}

describe("the shared hooks on the server", () => {
  it("render without the browser's globals", () => {
    expect(typeof window).toBe("undefined");
    expect(renderToStaticMarkup(<Probe />)).toBe("<div>false false false false false true</div>");
  });
});
