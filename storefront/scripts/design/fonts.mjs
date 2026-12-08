// The build's font files, for design/fonts/ (spec 11, section 3.2); used by scripts/design-fonts.mjs
// and the design tests (no `import.meta`: Playwright loads it as CommonJS).

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { sha256 } from "./common.mjs";
import { normaliseFamily } from "./extract.mjs";

export const FAMILIES = ["Archivo", "JetBrains Mono"];

function cssFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return cssFiles(full);
    return name.endsWith(".css") ? [full] : [];
  });
}

/** A descriptor's value, its whitespace normalised (builds minify their CSS differently). */
function descriptor(block, name) {
  return new RegExp(`${name}\\s*:\\s*([^;}]+)`)
    .exec(block)?.[1]
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ",")
    .trim();
}

/** The @font-face rules of the two families in a build's CSS, with the file each points at. */
export function readBuildFonts(css) {
  const faces = [];
  for (const [, block] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const family = normaliseFamily(descriptor(block, "font-family") ?? "");
    if (!FAMILIES.includes(family)) continue;
    const src = /url\(([^)]+\.woff2)\)/.exec(block)?.[1].replace(/^["']|["']$/g, "");
    if (!src) continue;
    faces.push({
      family,
      style: descriptor(block, "font-style") ?? "normal",
      weight: descriptor(block, "font-weight") ?? "400",
      stretch: descriptor(block, "font-stretch") ?? null,
      unicodeRange: descriptor(block, "unicode-range") ?? null,
      file: path.basename(src),
      src,
    });
  }
  const unique = new Map(
    faces.map((face) => [`${face.family}|${face.file}|${face.unicodeRange}`, face]),
  );
  return [...unique.values()].sort(
    (a, b) => a.family.localeCompare(b.family) || a.file.localeCompare(b.file),
  );
}

function buildFonts(dist) {
  const css = cssFiles(path.join(dist, "static"))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
  const faces = readBuildFonts(css);
  for (const family of FAMILIES) {
    if (!faces.some((face) => face.family === family)) {
      throw new Error(`no @font-face for ${family} in ${dist}/static (built?)`);
    }
  }
  return faces;
}

/** The build's fonts as design/fonts/fonts.json records them. */
export function buildRecord(dist) {
  const media = path.join(dist, "static/media");
  return buildFonts(dist).map(({ src: _src, ...face }) => ({
    ...face,
    sha256: sha256(readFileSync(path.join(media, face.file))),
  }));
}

/** Differences between design/fonts/ and a build's fonts, naming each face that differs. */
export function fontProblems(fonts, dist) {
  const record = buildRecord(dist);
  const file = path.join(fonts, "fonts.json");
  if (!existsSync(file)) return ["design/fonts/fonts.json is missing"];
  const kept = JSON.parse(readFileSync(file, "utf8"));
  const key = (face) => JSON.stringify(face);
  const keptKeys = new Set(kept.map(key));
  const builtKeys = new Set(record.map(key));
  const problems = [
    ...record
      .filter((face) => !keptKeys.has(key(face)))
      .map((face) => `the build has ${key(face)}, design/fonts/ does not`),
    ...kept
      .filter((face) => !builtKeys.has(key(face)))
      .map((face) => `design/fonts/ has ${key(face)}, the build does not`),
  ];
  for (const face of record) {
    const copy = path.join(fonts, face.file);
    if (!existsSync(copy) || sha256(readFileSync(copy)) !== face.sha256) {
      problems.push(`design/fonts/${face.file} differs from the build's`);
    }
  }
  return problems;
}
