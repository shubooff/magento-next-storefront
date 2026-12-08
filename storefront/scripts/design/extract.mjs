// The element list of a board or a page region (spec 11, sections 3.2 step 5 and 5.2).
//
// `extractInPage` runs in the browser (passed to `page.evaluate`), so it is self-contained: no
// imports, no closures. The export runs it on a board to write `layout.json`; the tests run the
// same function on the storefront region and compare. `normaliseLayout` turns its raw computed
// values into the stored form (colours as OKLab with alpha at full precision).

import { toOklab } from "./colour.mjs";

export const STYLE_PROPERTIES = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStretch",
  "lineHeight",
  "letterSpacing",
  "color",
  "backgroundColor",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomRightRadius",
  "borderBottomLeftRadius",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "rowGap",
  "columnGap",
  "opacity",
];

export const COLOUR_PROPERTIES = new Set([
  "color",
  "backgroundColor",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
]);

/**
 * Runs in the page. `root`: the region's selector (null: the whole document). `slots`: selectors of
 * image slots and masked elements, listed with the role "slot" and no text. `textMasks`: selectors
 * whose text is not compared (their box and style still are).
 *
 * @param {{ root: string | null, slots: string[], textMasks: string[], properties: string[] }} options
 */
export function extractInPage({ root, slots, textMasks, properties }) {
  const rootElement = root ? document.querySelector(root) : document.body;
  if (!rootElement) return { error: `no element matches ${root}` };
  const origin = rootElement.getBoundingClientRect();
  const clean = (text) => (text ?? "").replace(/\s+/g, " ").trim();

  const visible = (element) => {
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    const style = getComputedStyle(element);
    return style.visibility !== "hidden" && style.display !== "none";
  };
  const matchesAny = (element, selectors) => selectors.some((s) => element.matches(s));
  const insideAny = (element, selectors) => selectors.some((s) => element.closest(s));

  const inputRole = (input) => {
    const type = (input.getAttribute("type") || "text").toLowerCase();
    if (type === "hidden") return null;
    if (type === "search") return "searchbox";
    if (["button", "submit", "reset", "image"].includes(type)) return "button";
    if (type === "checkbox") return "checkbox";
    if (type === "radio") return "radio";
    if (type === "range") return "slider";
    if (type === "number") return "spinbutton";
    return "textbox";
  };
  const named = (element) =>
    element.hasAttribute("aria-label") || element.hasAttribute("aria-labelledby");

  function role(element) {
    const explicit = element.getAttribute("role");
    if (explicit) return explicit.split(/\s+/)[0];
    const tag = element.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) return "heading";
    switch (tag) {
      case "main":
        return "main";
      case "nav":
        return "navigation";
      case "aside":
        return "complementary";
      case "header":
        return element.closest("main, article, aside, nav, section") ? null : "banner";
      case "footer":
        return element.closest("main, article, aside, nav, section") ? null : "contentinfo";
      case "form":
        return named(element) ? "form" : null;
      case "section":
        return named(element) ? "region" : null;
      case "a":
        return element.hasAttribute("href") ? "link" : null;
      case "button":
        return "button";
      // A disclosure's summary is a button to assistive technology (it toggles its details).
      case "summary":
        return "button";
      case "input":
        return inputRole(element);
      case "select":
        return element.multiple ? "listbox" : "combobox";
      case "textarea":
        return "textbox";
      case "ul":
      case "ol":
        return "list";
      case "li":
        return "listitem";
      case "img":
        return element.getAttribute("alt") === "" ? null : "img";
      case "table":
        return "table";
      case "p":
        return "paragraph";
      case "label":
        return "label";
      case "dialog":
        return "dialog";
      default:
        return null;
    }
  }

  // Text as a reader gets it: hidden and aria-hidden subtrees left out.
  function text(element) {
    let out = "";
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) out += node.textContent;
      else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.getAttribute("aria-hidden") === "true") continue;
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden") continue;
        out += ` ${text(node)} `;
      }
    }
    return clean(out);
  }

  const FROM_CONTENT = new Set([
    "link",
    "button",
    "heading",
    "listitem",
    "paragraph",
    "label",
    "cell",
    "tab",
    "menuitem",
    "option",
    "checkbox",
    "radio",
  ]);

  // An approximation of the accessible name, the same on both sides.
  function accessibleName(element, elementRole) {
    const labelledBy = element.getAttribute("aria-labelledby");
    if (labelledBy) {
      return clean(
        labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id))
          .filter(Boolean)
          .map((node) => text(node))
          .join(" "),
      );
    }
    const label = element.getAttribute("aria-label");
    if (label) return clean(label);
    const tag = element.tagName.toLowerCase();
    if (["input", "select", "textarea"].includes(tag)) {
      if (["submit", "button", "reset"].includes(element.type)) return clean(element.value);
      const byFor = element.id
        ? document.querySelector(`label[for="${CSS.escape(element.id)}"]`)
        : null;
      const wrapping = element.closest("label");
      const owner = byFor ?? wrapping;
      if (owner) return text(owner);
      return clean(element.getAttribute("title") || element.getAttribute("placeholder"));
    }
    if (tag === "img") return clean(element.getAttribute("alt"));
    if (FROM_CONTENT.has(elementRole)) return text(element);
    return clean(element.getAttribute("title"));
  }

  const elements = [];
  const walk = (element) => {
    if (!visible(element)) {
      // An element can be hidden while a child is visible (visibility), so keep walking unless it
      // is display: none.
      if (getComputedStyle(element).display === "none") return;
    } else {
      const isSlot = matchesAny(element, slots);
      const elementRole = isSlot ? "slot" : role(element);
      if (
        elementRole &&
        !insideAny(element.parentElement ?? element, slots.length ? slots : [":not(*)"])
      ) {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const styles = {};
        for (const property of properties) styles[property] = style[property];
        const level = elementRole === "heading" ? Number(element.tagName.slice(1)) || 0 : undefined;
        const name =
          isSlot || insideAny(element, textMasks) ? "" : accessibleName(element, elementRole);
        elements.push({
          role: elementRole,
          name: name.slice(0, 120),
          ...(level ? { level } : {}),
          tag: element.tagName.toLowerCase(),
          masked: isSlot || insideAny(element, textMasks),
          box: {
            x: rect.x - origin.x,
            y: rect.y - origin.y,
            width: rect.width,
            height: rect.height,
          },
          styles,
        });
      }
    }
    for (const child of element.children) walk(child);
  };
  walk(rootElement);
  return {
    origin: { x: origin.x, y: origin.y, width: origin.width, height: origin.height },
    elements,
  };
}

const round2 = (value) => Math.round(value * 100) / 100;

/** The first family, without quotes or next/font's hashed prefix (`__Archivo_3c2f1a` → Archivo). */
export function normaliseFamily(value) {
  const first = value
    .split(",")[0]
    .trim()
    .replace(/^["']|["']$/g, "");
  const hashed = /^__(.+?)_[0-9a-f]{4,}$/i.exec(first);
  return (hashed ? hashed[1] : first).replace(/_/g, " ");
}

const SIDES = ["Top", "Right", "Bottom", "Left"];

function normaliseStyles(styles) {
  const out = {};
  for (const [property, raw] of Object.entries(styles)) {
    // A side with no border has no visible colour (the board's is currentColor, the build's the
    // --border token Tailwind's base layer sets on every element); it is not compared.
    const side = SIDES.find((name) => property === `border${name}Color`);
    if (side && Number.parseFloat(styles[`border${side}Width`]) === 0) continue;
    if (COLOUR_PROPERTIES.has(property)) out[property] = toOklab(raw);
    else if (property === "fontFamily") out[property] = normaliseFamily(raw);
    else if (property === "letterSpacing") out[property] = raw === "normal" ? "0px" : raw;
    else if (property === "rowGap" || property === "columnGap")
      out[property] = raw === "normal" ? "0px" : raw;
    else out[property] = raw;
  }
  return out;
}

/** Adds keys (role, name, occurrence) and stores colours as OKLab; boxes to 1/100 px. */
export function normaliseLayout(raw) {
  if (raw.error) throw new Error(raw.error);
  const seen = new Map();
  const elements = raw.elements.map((element) => {
    const base = elementKey(element);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return {
      key: count === 1 ? base : `${base} #${count}`,
      role: element.role,
      name: element.name,
      ...(element.level ? { level: element.level } : {}),
      tag: element.tag,
      masked: element.masked,
      box: Object.fromEntries(Object.entries(element.box).map(([k, v]) => [k, round2(v)])),
      styles: normaliseStyles(element.styles),
    };
  });
  return {
    origin: Object.fromEntries(Object.entries(raw.origin).map(([k, v]) => [k, round2(v)])),
    elements,
  };
}

/**
 * `heading[1] "Page not found"`, `button "Search"`, `slot`.
 *
 * @param {{ role: string, name: string, level?: number }} element
 */
export function elementKey({ role, name, level }) {
  const head = level ? `${role}[${level}]` : role;
  return name ? `${head} "${name}"` : head;
}

function formatList(list, indent) {
  const lines = list.elements.map((element) => `${indent}  ${JSON.stringify(element)}`);
  return `{"origin": ${JSON.stringify(list.origin)}, "elements": [\n${lines.join(",\n")}\n${indent}]}`;
}

/** layout.json as committed: one element per line, so a diff names the elements that moved. */
export function formatLayout(layout) {
  const regions = Object.entries(layout.regions).map(
    ([name, list]) => `  ${JSON.stringify(name)}: ${formatList(list, "  ")}`,
  );
  return `{\n"board": ${formatList(layout.board, "")},\n"regions": {${regions.length ? `\n${regions.join(",\n")}\n` : ""}}\n}\n`;
}
