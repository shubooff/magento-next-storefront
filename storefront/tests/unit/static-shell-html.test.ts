import { describe, expect, it } from "vitest";

import { RESUME_MARKER, staticShell } from "../e2e/support/static-shell-html";

// The browser-test helper's HTML half (D-061, #170, #168). The documents copy React's and Next.js's
// output as `next start` 16.4.6 writes it (React 19.3): a pending boundary is
// `<!--$?--><template id="B:n"></template>fallback<!--/$-->`, an outlined segment is
// `<div hidden id="S:n">…</div>` followed by the script that calls `$RC("B:n","S:n")`.

const RC_DEFINITION =
  "$RC=function(a,b){if(b=document.getElementById(b))(a=document.getElementById(a))};";
const pending = (id: number, fallback: string) =>
  `<!--$?--><template id="B:${id}"></template>${fallback}<!--/$-->`;
const outlined = (id: number, html: string, definition = "") =>
  `<div hidden id="S:${id}">${html}</div><script>${definition}$RC("B:${id}","S:${id}")</script>`;
const resume = (id: number, html: string) =>
  `${RESUME_MARKER}<script>self.__next_f.push([1,"0:[]"])</script>${outlined(id, html)}`;

describe("staticShell", () => {
  it("moves a segment React outlined in the prelude into its boundary", () => {
    const prelude =
      `<html><body><main>${pending(1, '<p aria-busy="true"></p>')}</main>` +
      outlined(1, "<ul><li><div>Dresses</div></li></ul>", RC_DEFINITION);
    const { html, outlined: ids } = staticShell(prelude, false);
    expect(html).toBe(
      "<html><body><main><!--$--><ul><li><div>Dresses</div></li></ul><!--/$--></main>" +
        `<script>${RC_DEFINITION}</script>`,
    );
    expect(ids).toEqual(["B:1"]);
  });

  it("cuts a postponed document where the resumed render starts", () => {
    const prelude = `<html><body><header>${pending(0, "<span></span>")}</header>`;
    const document = `${prelude}${resume(0, "<span>2</span>")}</body></html>`;
    const { html, outlined: ids } = staticShell(document, true);
    expect(html).toBe(prelude);
    expect(ids).toEqual([]);
  });

  it("keeps outlined prerendered segments and drops resumed ones (#168)", () => {
    const prelude =
      `<body><header>${pending(0, "<span></span>")}</header>` +
      `<main>${pending(2, "<i></i>")}</main><footer>${pending(3, "<i></i>")}</footer>` +
      outlined(2, "<ul><li>E2E Simple $25.00</li></ul>", RC_DEFINITION) +
      outlined(3, '<nav aria-label="Shop">Women</nav>');
    const { html, outlined: ids } = staticShell(`${prelude}${resume(0, "<span>2</span>")}`, true);
    expect(html).toContain("<main><!--$--><ul><li>E2E Simple $25.00</li></ul><!--/$--></main>");
    expect(html).toContain('<footer><!--$--><nav aria-label="Shop">Women</nav><!--/$--></footer>');
    expect(html).toContain(`<header>${pending(0, "<span></span>")}</header>`);
    expect(html).not.toContain("hidden");
    expect(ids).toEqual(["B:2", "B:3"]);
  });

  it("replaces a fallback that holds boundaries of its own", () => {
    const fallback = `<div>${pending(5, "<b></b>")}<!--$--><i></i><!--/$--></div>`;
    const prelude = `<main>${pending(4, fallback)}<p>after</p></main>${outlined(4, "<h1>Done</h1>")}`;
    expect(staticShell(prelude, false).html).toBe(
      "<main><!--$--><h1>Done</h1><!--/$--><p>after</p></main><script></script>",
    );
  });

  it("applies instructions in order, so a segment can complete a boundary inside another", () => {
    const prelude =
      `<main>${pending(1, "<i></i>")}</main>` +
      outlined(1, `<section>${pending(2, "<b></b>")}</section>`) +
      outlined(2, "<p>Nested</p>");
    const { html, outlined: ids } = staticShell(prelude, false);
    expect(html).toBe(
      "<main><!--$--><section><!--$--><p>Nested</p><!--/$--></section><!--/$--></main>" +
        "<script></script><script></script>",
    );
    expect(ids).toEqual(["B:1", "B:2"]);
  });

  it("applies $RS: a completed segment replaces its placeholder", () => {
    const prelude =
      '<main><template id="P:3"></template></main>' +
      '<div hidden id="S:3"><p>Segment</p></div><script>$RS("S:3","P:3")</script>';
    expect(staticShell(prelude, false).html).toBe("<main><p>Segment</p></main><script></script>");
  });

  it("applies $RR like $RC: a boundary written out of place with its stylesheets", () => {
    const prelude =
      `<main>${pending(1, "<i></i>")}</main>` +
      '<div hidden id="S:1"><p>Styled</p></div>' +
      '<script>$RR("B:1","S:1",[["/_next/static/a.css","next"]])</script>';
    const { html, outlined: ids } = staticShell(prelude, false);
    expect(html).toContain("<main><!--$--><p>Styled</p><!--/$--></main>");
    expect(html).not.toContain("hidden");
    expect(ids).toEqual(["B:1"]);
  });

  it("finds segments React wraps for tables and SVG", () => {
    const prelude =
      `<table><tbody>${pending(1, "")}</tbody></table><svg>${pending(2, "")}</svg>` +
      '<table hidden><tr id="S:1"><td>Row</td></tr></table><script>$RC("B:1","S:1")</script>' +
      '<svg aria-hidden="true" style="display:none" id="S:2"><path d="M0"></path></svg>' +
      '<script>$RC("B:2","S:2")</script>';
    const { html } = staticShell(prelude, false);
    expect(html).toContain("<tbody><!--$--><td>Row</td><!--/$--></tbody>");
    expect(html).toContain('<svg><!--$--><path d="M0"></path><!--/$--></svg>');
  });

  it("keeps the fallback of a boundary that failed in the prerender ($RX)", () => {
    const prelude = `<main>${pending(1, "<i></i>")}</main><script>$RX("B:1","digest")</script>`;
    expect(staticShell(prelude, false).html).toContain(`<main>${pending(1, "<i></i>")}</main>`);
  });

  it("refuses an instruction it does not know", () => {
    expect(() => staticShell('<main></main><script>$RQ("B:1","S:1")</script>', false)).toThrow(
      /unknown React instruction/,
    );
  });

  it("refuses an unterminated comment instead of scanning forever", () => {
    const prelude =
      `<main><!--$?--><template id="B:1"></template><!-- cut` + outlined(1, "<p></p>");
    expect(() => staticShell(prelude, false)).toThrow(/unterminated comment/);
  });

  it("refuses a postponed document without the resumed render's first script", () => {
    expect(() => staticShell("<html><body><main></main></body></html>", true)).toThrow(
      /postponed response/,
    );
  });

  it("refuses a segment that is not where React writes it", () => {
    const prelude = `<main>${pending(1, "")}</main><div hidden id="S:1">x</div><p></p><script>$RC("B:1","S:1")</script>`;
    expect(() => staticShell(prelude, false)).toThrow(/segment S:1/);
  });
});
