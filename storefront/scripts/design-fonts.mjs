#!/usr/bin/env node
// pnpm design:fonts [<build output folder>] [--check]   (default: .next)
//
// Copies the font files the build ships (next/font's self-hosted Archivo and JetBrains Mono,
// app/styles/fonts.ts) into design/fonts/, with fonts.json describing each @font-face. The export
// serves these to the boards in place of Google's (spec 11, section 3.2), so a board draws with
// exactly the files the shop ships: Archivo's latin file is byte-identical to Google's, JetBrains
// Mono is not (the boards ask for weights 400–700, the build ships 100–800). `--check` fails when
// design/fonts/ differs from the build's; `pnpm test:design` runs it on its own build.

import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { FONTS } from "./design/canvas.mjs";
import { buildRecord, fontProblems } from "./design/fonts.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function main(argv) {
  const dist = path.resolve(APP, argv.find((arg) => !arg.startsWith("--")) ?? ".next");
  if (argv.includes("--check")) {
    const problems = fontProblems(FONTS, dist);
    for (const problem of problems) console.error(`design:fonts: ${problem}`);
    if (problems.length) {
      console.error(`design:fonts: run pnpm design:fonts ${path.relative(APP, dist)}`);
      return 1;
    }
    console.log("design:fonts: the font files match the build");
    return 0;
  }
  const record = buildRecord(dist);
  const media = path.join(dist, "static/media");
  rmSync(FONTS, { recursive: true, force: true });
  mkdirSync(FONTS, { recursive: true });
  for (const face of record) copyFileSync(path.join(media, face.file), path.join(FONTS, face.file));
  writeFileSync(path.join(FONTS, "fonts.json"), `${JSON.stringify(record, null, 2)}\n`);
  console.log(`design:fonts: ${record.length} font files copied to design/fonts/`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
