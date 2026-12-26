#!/usr/bin/env node
// pnpm design:export [--page <id>] [--board <file>] [--check]
//
// Renders every canvas board offline into design/reference/<page>/<Board>/ (spec 11, section 3.2):
// board.png (the whole board, notes hidden, image slots painted the mask colour), one <region>.png
// per manifest region (clipped to the region's board selector), and layout.json (the element list
// of the whole board and of each region; scripts/design/extract.mjs). Boards with a `theme` prop
// whose default is light are rendered again with the prop set to dark, into dark/ (the e-mails are
// light only, as the e-mails are, spec 11 section 5.5). index.json records, per board, one sha256 of
// everything it is drawn from (sourceHash) and the sha256 of every file written, with the render
// environment.
//
// The browser is the pinned Docker image's (scripts/design/browser.mjs); the script refuses any
// other. A board removed from the manifest (or moved to another page) has its folder and index
// entry removed by an export, and reported by `--check`.
// `--check` renders into a temporary folder and fails on any byte difference from the
// committed references, so a reference can always be reproduced from the committed source. A heavy
// job: check `pgrep -fl "next build|playwright|design-export"` first (spec 11, section 3.1).

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

import { BOARDS, DESIGN_IMAGE } from "../design/manifest.ts";
import {
  connectDockerBrowser,
  expectedChromiumVersion,
  startDockerBrowser,
} from "./design/browser.mjs";
import {
  BOARD_SLOTS,
  MASK_COLOUR,
  openBoard,
  REFERENCE,
  rendersOf,
  routeOffline,
  sha256,
  sourceHash,
  startCanvasServer,
} from "./design/canvas.mjs";
import {
  extractInPage,
  formatLayout,
  normaliseLayout,
  STYLE_PROPERTIES,
} from "./design/extract.mjs";

const CONCURRENCY = 2;

function option(argv, name) {
  const index = argv.indexOf(name);
  return index === -1 ? undefined : argv[index + 1];
}

async function renderBoard(browser, origin, entry, render, outDir) {
  const context = await browser.newContext({
    viewport: { width: entry.width, height: entry.height },
    deviceScaleFactor: 1,
    colorScheme: render.theme ?? entry.theme,
    reducedMotion: "reduce",
  });
  try {
    const blocked = await routeOffline(context);
    const page = await context.newPage();
    const errors = await openBoard(page, origin, entry.board, render.theme);
    if (blocked.length) throw new Error(`${entry.board}: external requests: ${blocked.join(", ")}`);
    const size = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    }));
    if (size.width !== entry.width || size.height !== entry.height) {
      throw new Error(
        `${entry.board}: the document is ${size.width} × ${size.height}, the canvas says ${entry.width} × ${entry.height}`,
      );
    }
    const slots = [...BOARD_SLOTS, ...(entry.mask?.board ?? [])];
    // The whole board paints every slot; a region paints only those inside it, as the tests paint
    // the page's (tests/design/support/design.ts): a slot under an overlay (the home page's images
    // behind the search palette, DS-9) would otherwise be painted over the region in front of it.
    const shot = (clip, root = null, extra = []) =>
      page.screenshot({
        clip,
        animations: "disabled",
        caret: "hide",
        mask: [
          ...slots.map((selector) => page.locator(root ? `${root} ${selector}` : selector)),
          ...extra.map((selector) => page.locator(selector)),
        ],
        maskColor: MASK_COLOUR,
      });
    const dir = path.join(outDir, render.folder);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, "board.png"),
      await shot({ x: 0, y: 0, width: entry.width, height: entry.height }),
    );
    // A region's own masks (an area another task owns, inside a region this one checks) apply to
    // that region only, scoped to its root.
    const extract = (root, extra = []) =>
      page
        .evaluate(extractInPage, {
          root,
          slots: [...slots, ...extra],
          textMasks: [...(entry.mask?.board ?? []), ...extra],
          properties: STYLE_PROPERTIES,
        })
        .then(normaliseLayout);
    const layout = { board: await extract(null), regions: {} };
    for (const region of entry.regions ?? []) {
      const box = await page.locator(region.board).first().boundingBox();
      if (!box)
        throw new Error(
          `${entry.board}: region ${region.name} (${region.board}) is not on the board`,
        );
      const own = (region.mask?.board ?? []).map((selector) => `${region.board} ${selector}`);
      const clip = region.crop ? { ...box, height: Math.min(box.height, region.crop.height) } : box;
      writeFileSync(path.join(dir, `${region.name}.png`), await shot(clip, region.board, own));
      layout.regions[region.name] = await extract(region.board, own);
    }
    writeFileSync(path.join(dir, "layout.json"), formatLayout(layout));
    return errors;
  } finally {
    await context.close();
  }
}

function listFiles(dir, base = dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return listFiles(full, base);
    return [path.relative(base, full).split(path.sep).join("/")];
  });
}

/** The `<page>/<Board>` folders under a reference root. */
function referenceFolders(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((page) => page.isDirectory())
    .flatMap((page) =>
      readdirSync(path.join(root, page.name), { withFileTypes: true })
        .filter((board) => board.isDirectory())
        .map((board) => `${page.name}/${board.name}`),
    );
}

/**
 * References no manifest entry owns any more (a board removed from the canvas and the manifest, or
 * moved to another page): `index.json` entries and `<page>/<Board>` folders.
 */
export function findOrphans(boards, indexBoards, folders) {
  const files = new Set(boards.map((entry) => entry.board));
  const expected = new Set(
    boards.map((entry) => `${entry.page}/${entry.board.replace(/\.dc\.html$/, "")}`),
  );
  return {
    index: Object.keys(indexBoards)
      .filter((file) => !files.has(file))
      .sort(),
    folders: folders.filter((folder) => !expected.has(folder)).sort(),
  };
}

function boardDir(root, entry) {
  return path.join(root, entry.page, entry.board.replace(/\.dc\.html$/, ""));
}

function indexEntry(root, entry) {
  const dir = boardDir(root, entry);
  return {
    page: entry.page,
    source: sourceHash(entry.board),
    files: Object.fromEntries(
      listFiles(dir)
        .sort()
        .map((file) => [file, sha256(readFileSync(path.join(dir, file)))]),
    ),
  };
}

async function main(argv) {
  const pageFilter = option(argv, "--page");
  const boardFilter = option(argv, "--board");
  const check = argv.includes("--check");
  const entries = BOARDS.filter(
    (entry) =>
      (!pageFilter || entry.page === pageFilter) &&
      (!boardFilter || entry.board === boardFilter || entry.board === `${boardFilter}.dc.html`),
  );
  if (entries.length === 0) {
    console.error("design:export: no board matches");
    return 2;
  }
  const root = check ? mkdtempSync(path.join(tmpdir(), "design-export-")) : REFERENCE;
  const started = Date.now();
  const docker = await startDockerBrowser();
  const server = await startCanvasServer();
  let status = 0;
  try {
    const browser = await connectDockerBrowser(chromium, docker.wsEndpoint);
    const grayscale = entries.some((entry) => entry.antialias === "grayscale")
      ? await connectDockerBrowser(chromium, docker.wsEndpoint, { grayscale: true })
      : null;
    const queue = [...entries];
    const work = async () => {
      for (let entry = queue.shift(); entry; entry = queue.shift()) {
        const dir = boardDir(root, entry);
        rmSync(dir, { recursive: true, force: true });
        for (const render of rendersOf(entry)) {
          const errors = await renderBoard(
            entry.antialias === "grayscale" ? grayscale : browser,
            server.origin,
            entry,
            render,
            dir,
          );
          for (const error of errors)
            console.warn(`  ${entry.board}${render.theme ? " (dark)" : ""}: page error: ${error}`);
        }
        console.log(`design:export: ${entry.page}/${entry.board}`);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, work));
    await browser.close();
    await grayscale?.close();

    const indexFile = path.join(REFERENCE, "index.json");
    const committed = existsSync(indexFile)
      ? JSON.parse(readFileSync(indexFile, "utf8"))
      : { boards: {} };
    if (check) {
      const problems = [];
      for (const entry of entries) {
        const fresh = boardDir(root, entry);
        const kept = boardDir(REFERENCE, entry);
        const files = new Set([...listFiles(fresh), ...listFiles(kept)]);
        for (const file of [...files].sort()) {
          const a = path.join(fresh, file);
          const b = path.join(kept, file);
          if (!existsSync(b))
            problems.push(`${entry.page}/${entry.board}: ${file} is not committed`);
          else if (!existsSync(a))
            problems.push(`${entry.page}/${entry.board}: ${file} was not rendered`);
          else if (!readFileSync(a).equals(readFileSync(b))) {
            problems.push(`${entry.page}/${entry.board}: ${file} differs`);
          }
        }
        if (
          JSON.stringify(committed.boards[entry.board]) !== JSON.stringify(indexEntry(root, entry))
        ) {
          problems.push(`${entry.page}/${entry.board}: index.json is out of date`);
        }
      }
      const orphans = findOrphans(BOARDS, committed.boards, referenceFolders(REFERENCE));
      for (const file of orphans.index)
        problems.push(`index.json lists ${file}, which the manifest does not`);
      for (const folder of orphans.folders)
        problems.push(`design/reference/${folder} belongs to no board in the manifest`);
      for (const problem of problems) console.error(`design:export --check: ${problem}`);
      status = problems.length ? 1 : 0;
      if (!status)
        console.log(`design:export --check: ${entries.length} boards reproduced byte for byte`);
    } else {
      const index = {
        environment: { image: DESIGN_IMAGE, chromium: expectedChromiumVersion() },
        boards: { ...committed.boards },
      };
      for (const entry of entries) index.boards[entry.board] = indexEntry(REFERENCE, entry);
      // Remove what no board owns any more, so the references follow the canvas.
      const orphans = findOrphans(BOARDS, index.boards, referenceFolders(REFERENCE));
      for (const file of orphans.index) {
        delete index.boards[file];
        console.log(`design:export: removed ${file} from index.json (not in the manifest)`);
      }
      for (const folder of orphans.folders) {
        rmSync(path.join(REFERENCE, folder), { recursive: true, force: true });
        console.log(`design:export: removed design/reference/${folder} (no board in the manifest)`);
      }
      index.boards = Object.fromEntries(
        Object.entries(index.boards).sort(([a], [b]) => a.localeCompare(b)),
      );
      writeFileSync(indexFile, `${JSON.stringify(index, null, 1)}\n`);
    }
    console.log(
      `design:export: ${entries.length} boards in ${Math.round((Date.now() - started) / 1000)} s`,
    );
  } catch (error) {
    console.error(`design:export: ${error.stack ?? error.message}`);
    status = 1;
  } finally {
    server.close();
    docker.stop();
    if (check) rmSync(root, { recursive: true, force: true });
  }
  return status;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exit(await main(process.argv.slice(2)));
