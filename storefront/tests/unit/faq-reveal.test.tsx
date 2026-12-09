// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { FaqAccordion } from "@/blocks/Faq/accordion";
import { FaqFrame } from "@/blocks/Faq/frame";

// #432: an answer the browser opens before the accordion hydrates (a text fragment, find-in-page)
// stays open. Until then the frame's native <details> are shown, and the accordion takes over with
// the frame's open answer. The browser half (Chrome's search, the held chunks) is in
// tests/e2e/cms-acceptance.spec.ts; here the hand-over, against the server's markup.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ITEMS = [
  { question: "How long does delivery take?", answer: "Two to four working days." },
  { question: "Can I change my order?", answer: "Yes, until it ships." },
  { question: "Do you ship abroad?", answer: "Not yet." },
];

/** `LazyFaq` without next/dynamic: the frame until the accordion is ready, then the accordion. */
function Faq() {
  const [ready, setReady] = useState(false);
  return (
    <>
      {ready ? null : <FaqFrame items={ITEMS} />}
      <FaqAccordion items={ITEMS} ready={ready} onReady={setReady} />
    </>
  );
}

let container: HTMLElement;
let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container?.remove();
});

const details = () => [...container.querySelectorAll("details")];
const accordion = () => container.querySelector('[data-slot="accordion"][data-orientation]');
const expanded = () =>
  [...container.querySelectorAll('button[data-slot="accordion-trigger"]')].map((trigger) =>
    trigger.getAttribute("aria-expanded"),
  );
const hidden = () =>
  [...accordion()!.querySelectorAll('[data-slot="accordion-content"]')].map((panel) =>
    panel.getAttribute("hidden"),
  );

/** The server's markup, changed as the browser would change it, then hydrated. */
async function hydrate(change: () => void) {
  container = document.createElement("section");
  container.innerHTML = renderToString(<Faq />);
  document.body.append(container);
  change();
  await act(async () => {
    root = hydrateRoot(container, <Faq />);
  });
}

describe("the Faq at hydration (#432)", () => {
  it("shows the frame and hides the accordion in the server's markup", () => {
    const markup = renderToString(<Faq />);
    expect(markup).toMatch(/<details[^>]*open=""/);
    expect(markup).toMatch(/data-slot="accordion"[^>]*class="[^"]*not-data-ready:hidden/);
    expect(markup).not.toMatch(/ data-ready=/);
  });

  it("opens the answer the browser opened in the frame before it hydrated", async () => {
    await hydrate(() => {
      // A text fragment's or find-in-page's reveal: the browser opens the item, and its exclusive
      // group (one `name`) closes the first.
      details()[1]!.open = true;
      details()[0]!.open = false;
    });
    expect(details()).toHaveLength(0);
    expect(accordion()!.hasAttribute("data-ready")).toBe(true);
    expect(expanded()).toEqual(["false", "true", "false"]);
    expect(hidden()).toEqual(["until-found", null, "until-found"]);
  });

  it("closes every answer when the frame had none open", async () => {
    await hydrate(() => {
      details()[0]!.open = false;
    });
    expect(expanded()).toEqual(["false", "false", "false"]);
  });

  it("keeps the first answer open, and the closed ones findable, when nothing changed", async () => {
    await hydrate(() => {});
    expect(details()).toHaveLength(0);
    expect(expanded()).toEqual(["true", "false", "false"]);
    expect(hidden()).toEqual([null, "until-found", "until-found"]);
  });

  it("takes over from the frame when it mounts on the client (a client-side navigation)", async () => {
    container = document.createElement("section");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root!.render(<Faq />));
    expect(details()).toHaveLength(0);
    expect(accordion()!.hasAttribute("data-ready")).toBe(true);
    expect(expanded()).toEqual(["true", "false", "false"]);
  });

  it("moves keyboard focus from the frame's question to the accordion's", async () => {
    await hydrate(() => {
      container.querySelectorAll("summary")[2]!.focus();
    });
    expect(document.activeElement).toBe(
      container.querySelectorAll('button[data-slot="accordion-trigger"]')[2],
    );
  });

  it("leaves focus alone when it was not in the frame", async () => {
    const outside = document.createElement("button");
    document.body.append(outside);
    await hydrate(() => outside.focus());
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});
