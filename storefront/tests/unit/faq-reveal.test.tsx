// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { FaqAccordion } from "@/blocks/Faq/accordion";

// #432: an answer the browser reveals before the accordion hydrates (a text fragment, find-in-page)
// stays open through hydration. The browser half (the scripts, the frame, Chrome's search) is in
// tests/e2e/cms-acceptance.spec.ts; here the accordion's hydration, against the server's markup.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ITEMS = [
  { question: "How long does delivery take?", answer: "Two to four working days." },
  { question: "Can I change my order?", answer: "Yes, until it ships." },
  { question: "Do you ship abroad?", answer: "Not yet." },
];

let container: HTMLElement;
afterEach(() => container?.remove());

const panels = () => [...container.querySelectorAll('[data-slot="accordion-content"]')];
const expanded = () =>
  [...container.querySelectorAll('[data-slot="accordion-trigger"]')].map((trigger) =>
    trigger.getAttribute("aria-expanded"),
  );

/** The server's markup, changed as the browser would change it, then hydrated. */
async function hydrate(change: (closed: Element[]) => void) {
  container = document.createElement("section");
  container.innerHTML = renderToString(<FaqAccordion items={ITEMS} />);
  document.body.append(container);
  change(panels().filter((panel) => panel.hasAttribute("data-closed")));
  await act(async () => {
    hydrateRoot(container, <FaqAccordion items={ITEMS} />);
  });
}

describe("FaqAccordion at hydration (#432)", () => {
  it("has the server-only script right after the accordion in the server's markup", () => {
    const markup = renderToString(<FaqAccordion items={ITEMS} />);
    expect(markup).toMatch(/<\/div><script>document\.currentScript\.previousElementSibling/);
    expect(markup).toContain('"until-found"');
  });

  it("opens the answer the browser revealed before it hydrated, one open at a time", async () => {
    await hydrate((closed) => closed[0]!.removeAttribute("hidden"));
    expect(expanded()).toEqual(["false", "true", "false"]);
    expect(panels().map((panel) => panel.getAttribute("hidden"))).toEqual([
      "until-found",
      null,
      "until-found",
    ]);
    // Its script has run in the server's HTML; hydration takes it out.
    expect(container.querySelector("script")).toBeNull();
  });

  it("keeps the first answer open, and the closed ones findable, when nothing was revealed", async () => {
    await hydrate((closed) =>
      closed.forEach((panel) => panel.setAttribute("hidden", "until-found")),
    );
    expect(expanded()).toEqual(["true", "false", "false"]);
    expect(panels().map((panel) => panel.getAttribute("hidden"))).toEqual([
      null,
      "until-found",
      "until-found",
    ]);
  });

  it("writes no script in a render on the client (a client-side navigation)", async () => {
    container = document.createElement("section");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<FaqAccordion items={ITEMS} />));
    expect(container.querySelector("script")).toBeNull();
    expect(expanded()).toEqual(["true", "false", "false"]);
    await act(async () => root.unmount());
  });
});
