#!/usr/bin/env node
// pnpm design:tokens [--check]
//
// Generates the token blocks of app/styles/tokens.css from the design system's tokens.json
// (design/source/design-system/tokens.json; spec 11 sections 2 and 9, spec 07 section 3). Each
// block sits between `/* design:tokens begin <name> … */` and `/* design:tokens end <name> */`;
// everything outside the markers is hand-written and kept. `--check` (CI's `static`) fails when a
// block differs from what tokens.json gives, so a hand edit of a value fails: change the artifact.
//
// The blocks: the interface type scale and the easing (in `@theme static`), the colour tokens
// (`:root, [data-theme]`, as `light-dark(<light>, <dark>)`), the small radii (as fractions of
// `--radius`, so a shop's one radius still scales them), the radius, durations and heading width
// and weight (`:root`), and the figure utilities' sizes. Sizes are written in rem (px / 16), as
// before. Not generated: the type styles' weights (a component sets its weight), the font
// families (next/font's variables), spacing and shadows (Tailwind's defaults, equal to
// tokens.json's).

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOKENS_JSON = path.join(APP, "design/source/design-system/tokens.json");
const TOKENS_CSS = path.join(APP, "app/styles/tokens.css");

const SOURCE_NOTE = "generated from design/source/design-system/tokens.json by pnpm design:tokens";

function px(value) {
  const match = /^(\d+(?:\.\d+)?)px$/.exec(value);
  if (!match) throw new Error(`not a px value: ${value}`);
  return Number(match[1]);
}

/** 12px → 0.75rem; 16px → 1rem. */
export function rem(value) {
  return `${Number((px(value) / 16).toFixed(4))}rem`;
}

function tokenList(group, name) {
  const value = group.tokens.find((token) => token.name === name)?.value;
  if (value === undefined) throw new Error(`tokens.json has no ${name}`);
  return value;
}

function styles(tokens, groupName) {
  const group = tokens.type.groups.find((candidate) => candidate.name === groupName);
  if (!group) throw new Error(`tokens.json has no type group "${groupName}"`);
  return group.styles;
}

/** The generated blocks, by name; each is the text between its markers, indented as in the file. */
export function generateBlocks(tokens) {
  const interfaceScale = styles(tokens, "Interface")
    .flatMap((style) => [
      `  --${style.name}: ${rem(style.fontSize)};`,
      `  --${style.name}--line-height: ${rem(style.lineHeight)};`,
    ])
    .join("\n");
  const easing = tokenList(tokens.easing, "ease-standard");

  const colours = tokens.color.tokens
    .map((token) => `  --${token.name}: light-dark(${token.value.light}, ${token.value.dark});`)
    .join("\n");

  const radius = px(tokenList(tokens.radius, "radius"));
  const fraction = (name) => Number((px(tokenList(tokens.radius, name)) / radius).toFixed(4));
  const radii = [
    `  --radius-sm: calc(var(--radius) * ${fraction("radius-sm")});`,
    `  --radius-md: calc(var(--radius) * ${fraction("radius-md")});`,
  ].join("\n");

  const scalars = [
    `  --radius: ${radius}px;`,
    `  --duration-fast: ${tokenList(tokens.duration, "duration-fast")};`,
    `  --duration-slow: ${tokenList(tokens.duration, "duration-slow")};`,
    `  --heading-stretch: ${tokenList(tokens.heading, "heading-stretch")};`,
    `  --heading-weight: ${tokenList(tokens.heading, "heading-weight")};`,
  ].join("\n");

  const figures = styles(tokens, "Figures")
    .map((style) =>
      [
        `@utility ${style.name} {`,
        "  font-family: var(--font-mono);",
        "  font-variant-numeric: tabular-nums;",
        "  hyphens: none;",
        `  font-size: ${rem(style.fontSize)};`,
        `  line-height: ${rem(style.lineHeight)};`,
        "}",
      ].join("\n"),
    )
    .join("\n\n");

  return {
    "type-scale": `${interfaceScale}\n  --ease-standard: ${easing};`,
    colours,
    radii,
    scalars,
    figures,
  };
}

const MARKER =
  /([ \t]*)\/\* design:tokens begin ([\w-]+)[^*]*\*\/\n([\s\S]*?)\n[ \t]*\/\* design:tokens end \2 \*\//g;

/** tokens.css with every marked block replaced; throws when a block has no markers. */
export function applyBlocks(css, blocks) {
  const seen = new Set();
  const out = css.replace(MARKER, (_, indent, name) => {
    if (!(name in blocks)) throw new Error(`tokens.css marks an unknown block "${name}"`);
    seen.add(name);
    return [
      `${indent}/* design:tokens begin ${name} (${SOURCE_NOTE}) */`,
      blocks[name],
      `${indent}/* design:tokens end ${name} */`,
    ].join("\n");
  });
  for (const name of Object.keys(blocks)) {
    if (!seen.has(name)) throw new Error(`tokens.css has no design:tokens markers for "${name}"`);
  }
  return out;
}

function main(argv) {
  const tokens = JSON.parse(readFileSync(TOKENS_JSON, "utf8"));
  const css = readFileSync(TOKENS_CSS, "utf8");
  const generated = applyBlocks(css, generateBlocks(tokens));
  if (argv.includes("--check")) {
    if (generated === css) {
      console.log("design:tokens: tokens.css matches tokens.json");
      return 0;
    }
    const before = css.split("\n");
    const after = generated.split("\n");
    for (let i = 0; i < Math.max(before.length, after.length); i++) {
      if (before[i] !== after[i]) {
        console.error(`design:tokens: tokens.css line ${i + 1}: "${before[i]}" → "${after[i]}"`);
        break;
      }
    }
    console.error("design:tokens: tokens.css differs from tokens.json; run pnpm design:tokens");
    return 1;
  }
  writeFileSync(TOKENS_CSS, generated);
  console.log("design:tokens: tokens.css written from tokens.json");
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
