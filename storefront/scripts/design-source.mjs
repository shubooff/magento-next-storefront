#!/usr/bin/env node
// pnpm design:source --record --design-system-version <v> --canvas-version <v>
// pnpm design:source --check
//
// The pinned copy of the two approved artifacts (spec 11, section 2; D-092). A session pulls them
// with the Artifact tool into design/source/ (the artifacts are private claude.ai pages, so no
// script can), then `--record` writes design/source/source.json: the artifacts' URLs and versions,
// when they were pulled, and the sha256 of every file. `--check` (CI's `static`) fails when:
// - a file under design/source/ was changed, added or removed since the record;
// - design/manifest.ts does not list exactly the boards of the canvas's canvas.json, or an entry's
//   page, title, size or theme differs from the canvas;
// - an active board has no route or regions, or an expected-fail region names no issue;
// - the canvas's copy of the design system's tokens.json differs from the design system's own
//   (the boards would draw with other values than tokens.css);
// - a board's reference is older than the board or than a source it shares (#755): what it is drawn
//   from now has another hash than design/reference/index.json keeps from its export;
// - the image in design/manifest.ts is not @playwright/test's version pinned by digest.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { BOARDS } from "../design/manifest.ts";
import { checkImageVersion } from "./design/browser.mjs";
import {
  boardProps,
  CANVAS,
  readCanvas,
  REFERENCE,
  sha256,
  SOURCE,
  sourceHash,
} from "./design/canvas.mjs";

export const ARTIFACTS = {
  designSystem: "https://claude.ai/artifact/3zwEq3x3M5E1gn4BaJ4LRf",
  canvas: "https://claude.ai/artifact/TbMRV5NTYsLigQaG7kQFdM",
};

const RECORD = path.join(SOURCE, "source.json");

/** Every file under `dir` but source.json, as sorted POSIX paths relative to it. */
export function listFiles(dir, base = dir) {
  return readdirSync(dir)
    .flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return listFiles(full, base);
      const relative = path.relative(base, full).split(path.sep).join("/");
      return relative === "source.json" ? [] : [relative];
    })
    .sort();
}

export function hashFiles(dir) {
  return Object.fromEntries(
    listFiles(dir).map((file) => [file, sha256(readFileSync(path.join(dir, file)))]),
  );
}

/** Differences between the recorded hashes and the files on disk. */
export function compareHashes(recorded, actual) {
  const problems = [];
  for (const [file, hash] of Object.entries(actual)) {
    if (!(file in recorded)) problems.push(`design/source/${file} is not in source.json`);
    else if (recorded[file] !== hash) problems.push(`design/source/${file} changed`);
  }
  for (const file of Object.keys(recorded)) {
    if (!(file in actual)) problems.push(`design/source/${file} is missing`);
  }
  return problems;
}

/** Differences between the manifest and the canvas. */
export function compareManifest(boards, canvas, propsOf) {
  const problems = [];
  const listed = new Map(boards.map((entry) => [entry.board, entry]));
  if (listed.size !== boards.length) problems.push("design/manifest.ts lists a board twice");
  for (const [file, drawn] of Object.entries(canvas.boards)) {
    const entry = listed.get(file);
    if (!entry) {
      problems.push(`${file} (${drawn.title}) is on the canvas but not in design/manifest.ts`);
      continue;
    }
    const props = propsOf(file);
    const expected = {
      page: drawn.page,
      title: drawn.title,
      width: drawn.w,
      height: drawn.h,
      theme: props.theme?.default ?? "light",
      // Header and Footer declare `theme` without an editor: they take the scheme of the board around them.
      themeProp: Boolean(props.theme?.editor),
    };
    for (const [field, value] of Object.entries(expected)) {
      if (entry[field] !== value) {
        problems.push(
          `${file}: ${field} is ${JSON.stringify(entry[field])}, the canvas says ${JSON.stringify(value)}`,
        );
      }
    }
    if (entry.status === "active") {
      if (!entry.route) problems.push(`${file} is active but has no route`);
      if (!entry.regions?.length) problems.push(`${file} is active but has no regions`);
    }
    for (const region of entry.regions ?? []) {
      if (region.status === "expected-fail" && !region.issue) {
        problems.push(`${file}: region ${region.name} is expected-fail without an issue`);
      }
    }
    for (const interaction of entry.interactions ?? []) {
      if (interaction.status === "expected-fail" && !interaction.issue) {
        problems.push(`${file}: interaction ${interaction.name} is expected-fail without an issue`);
      }
    }
  }
  for (const file of listed.keys()) {
    if (!(file in canvas.boards))
      problems.push(`${file} is in design/manifest.ts but not on the canvas`);
  }
  return problems;
}

/** The boards whose reference is older than what they are drawn from, or not exported at all. */
export function staleReferences(boards, indexBoards, hashOf) {
  return boards.flatMap(({ board, page }) => {
    const exported = indexBoards[board]?.source;
    try {
      if (exported === hashOf(board)) return [];
    } catch (error) {
      return [error.message];
    }
    const what = exported ? "is older than its board or a source it shares" : "is not exported";
    return [`the reference of ${page}/${board} ${what}; run pnpm design:export --page ${page}`];
  });
}

function tokensDrift() {
  const own = path.join(SOURCE, "design-system/tokens.json");
  const copy = path.join(CANVAS, "ds/northloom/tokens.json");
  if (!existsSync(own) || !existsSync(copy)) return ["tokens.json is missing from design/source/"];
  return sha256(readFileSync(own)) === sha256(readFileSync(copy))
    ? []
    : ["the canvas's ds/northloom/tokens.json differs from the design system's tokens.json"];
}

function option(argv, name) {
  const index = argv.indexOf(name);
  return index === -1 ? undefined : argv[index + 1];
}

/**
 * The artifact versions `--record` writes: both are required, as the Artifact tool's read printed
 * them, so new hashes are never saved beside an old version number.
 */
export function recordVersions(argv) {
  const designSystem = option(argv, "--design-system-version");
  const canvas = option(argv, "--canvas-version");
  const missing = [
    ...(designSystem && !designSystem.startsWith("--") ? [] : ["--design-system-version"]),
    ...(canvas && !canvas.startsWith("--") ? [] : ["--canvas-version"]),
  ];
  if (missing.length) {
    return {
      error: `--record needs ${missing.join(" and ")} (the versions the Artifact tool's read printed)`,
    };
  }
  return { designSystem, canvas };
}

function main(argv) {
  if (argv.includes("--record")) {
    const versions = recordVersions(argv);
    if (versions.error) {
      console.error(`design:source: ${versions.error}`);
      return 2;
    }
    const canvas = readCanvas();
    const record = {
      designSystem: {
        url: ARTIFACTS.designSystem,
        version: versions.designSystem,
      },
      canvas: {
        url: ARTIFACTS.canvas,
        version: versions.canvas,
        designSystemVersion: canvas.designSystems?.[0]?.version ?? null,
      },
      runtime: "the canvas type's artifact-type/dc-runtime.js, served to boards as ./support.js",
      pulledAt: new Date().toISOString(),
      files: hashFiles(SOURCE),
    };
    writeFileSync(RECORD, `${JSON.stringify(record, null, 2)}\n`);
    console.log(`design/source/source.json: ${Object.keys(record.files).length} files recorded`);
    return 0;
  }
  if (argv.includes("--check")) {
    if (!existsSync(RECORD)) {
      console.error("design/source/source.json is missing; run pnpm design:source --record");
      return 1;
    }
    const record = JSON.parse(readFileSync(RECORD, "utf8"));
    const problems = [
      ...compareHashes(record.files, hashFiles(SOURCE)),
      ...compareManifest(BOARDS, readCanvas(), boardProps),
      ...tokensDrift(),
      ...staleReferences(
        BOARDS,
        JSON.parse(readFileSync(path.join(REFERENCE, "index.json"), "utf8")).boards,
        (board) => sourceHash(board),
      ),
    ];
    try {
      checkImageVersion();
    } catch (error) {
      problems.push(error.message);
    }
    for (const problem of problems) console.error(`design:source: ${problem}`);
    if (problems.length) return 1;
    console.log(
      `design:source: ${Object.keys(record.files).length} files match source.json; ` +
        `the manifest lists the canvas's ${BOARDS.length} boards`,
    );
    return 0;
  }
  console.error("usage: pnpm design:source --record | --check");
  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
