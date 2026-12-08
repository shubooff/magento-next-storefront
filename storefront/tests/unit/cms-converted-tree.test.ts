// @vitest-environment happy-dom
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import { SCHEMA_VERSION } from "@/blocks/migrations";
import { BLOCKS } from "@/blocks/registry";
import { richTextEditor } from "@/blocks/RichText/editor";

// Convert to visual (spec 04, section 3.6; D-114): the trees Magento's converter makes from a page
// saved by its WYSIWYG editor and one saved by Page Builder (`Shubo_Content`'s integration test
// writes them to the file below and checks it). Each block must parse with its schema, and each
// RichText body must load into Puck's rich-text field and come back unchanged, so the editor's first
// edit changes nothing but the edit.

const TREES = resolve(
  import.meta.dirname,
  "../../../magento/app/code/Shubo/Content/Test/Integration/_files/converted-trees.json",
);

type Block = { type: string; props: Record<string, unknown> };
type Converted = { tree: { root: { props: object }; content: Block[] }; report: string[] };
const trees = JSON.parse(readFileSync(TREES, "utf8")) as Record<string, Converted>;

/** Puck's own rich-text extension (not exported by `@puckeditor/core`) and TipTap's editor, as Puck loads them. */
async function puckRichText() {
  const require = createRequire(import.meta.url);
  const dist = dirname(require.resolve("@puckeditor/core"));
  const chunk = readdirSync(dist).find(
    (file) =>
      file.endsWith(".mjs") &&
      /export \{\s*PuckRichText\s*\}/.test(readFileSync(join(dist, file), "utf8")),
  );
  if (!chunk) throw new Error("PuckRichText not found in @puckeditor/core's build");
  const { PuckRichText } = await import(pathToFileURL(join(dist, chunk)).href);
  // TipTap's ES module from Puck's own dependencies, so the extensions and the editor share ProseMirror.
  const core = createRequire(join(dist, chunk))
    .resolve("@tiptap/core")
    .replace(/index\.cjs$/, "index.js");
  const { Editor } = await import(pathToFileURL(core).href);
  const field = richTextEditor.fields!.body as { options?: object };
  return (body: string) =>
    new Editor({
      extensions: [PuckRichText.configure(field.options)],
      content: body,
      // Puck's rich-text editor parses with full white space (`useSyncedEditor`).
      parseOptions: { preserveWhitespace: "full" },
    });
}

describe("Convert to visual's trees", () => {
  it("are written in the code's schema version, with the blocks the converter makes", () => {
    expect(SCHEMA_VERSION).toBe(1);
    expect(Object.keys(trees).sort()).toEqual(["pagebuilder", "wysiwyg"]);
    for (const { tree } of Object.values(trees)) {
      expect(tree.root).toEqual({ props: {} });
      expect(new Set(tree.content.map((block) => block.type))).toEqual(
        new Set(["RichText", "Image", "SpecTable"]),
      );
    }
  });

  it("parse with each block's schema", () => {
    for (const [name, { tree }] of Object.entries(trees)) {
      for (const block of tree.content) {
        const parsed = BLOCKS[block.type]!.schema.safeParse(block.props);
        expect(parsed.error?.issues ?? [], `${name}: ${String(block.props.id)}`).toEqual([]);
      }
    }
  });

  it("hold RichText bodies that Puck's rich-text field loads and gives back unchanged", async () => {
    const editor = await puckRichText();
    const bodies = Object.values(trees).flatMap(({ tree }) =>
      tree.content
        .filter((block) => block.type === "RichText")
        .map((block) => String(block.props.body)),
    );
    expect(bodies.length).toBeGreaterThanOrEqual(4);
    for (const body of bodies) {
      const loaded = editor(body);
      expect(loaded.getHTML()).toBe(body);
      // An edit changes nothing but the edit.
      loaded.commands.insertContentAt(loaded.state.doc.content.size, "<p>Edited</p>");
      expect(loaded.getHTML()).toBe(`${body}<p>Edited</p>`);
      loaded.destroy();
    }
  });

  it("keep what the converter's own tests write, every case of its rich text included", async () => {
    // The PHP unit test's bodies (`HtmlConverterTest::richText`), written out here as well, so a
    // change on either side shows: each loads and comes back unchanged.
    const editor = await puckRichText();
    const link = 'target="" rel="noopener noreferrer nofollow"';
    const cases = [
      "<p><strong><em><s><u>all</u></s></em></strong> <code>c</code></p>",
      `<p><strong>a<em>b</em></strong> <a ${link} href="/x"><strong>cd</strong></a></p>`,
      "<p>one two<br>three</p><p>&nbsp;</p>",
      '<ol start="3"><li><p>three</p><ul><li><p>a</p></li></ul></li><li><p>four</p><p>more</p></li></ol>',
      "<ul><li><p></p><h3>Head</h3></li><li><p></p></li></ul>",
      "<blockquote><p>Said <em>so</em></p></blockquote><pre><code>a &lt; b\n  c</code></pre><hr>",
      `<p>5 &gt; 3 &amp; "q" <a ${link} href="/a?b=1&amp;c=&quot;d&quot;">l</a></p>`,
      `<p>x y <a ${link} href="mailto:a@b.test">z</a></p>`,
      "<p><strong>bold<br>break</strong></p>",
      "<h1>1</h1><h6>6</h6>",
    ];
    for (const body of cases) {
      const loaded = editor(body);
      expect(loaded.getHTML()).toBe(body);
      loaded.destroy();
    }
  });
});
