// What the pull request check runs within its time budget, and what it defers to the release check
// (#315, D-109). The candidates are what the diff selects (scripts/design/targets.mjs,
// scripts/e2e-targets.mjs); each is costed from the measured averages (timings.mjs) and ordered
// closest to the diff first: the import-graph distance from the spec's or board's own files to the
// nearest changed file (a recording counts from the file that sends its operation, one step
// further), the cheaper first among equals. They are taken in that order while the estimate stays
// within the budget; whatever does not fit is deferred, and every deferred item is named.
//
// - A shared foundation (a changed file that selects every page: the tokens, the shell,
//   components/ui/, a recording every page reads) selects each page's main board, light scheme
//   only (the smoke set, ordered by distance like the rest); the other boards it
//   selects, and the main boards' dark scheme, are deferred. A change that is one only through a
//   route handler's namer also runs its own boards, those it reaches past that file (#587), after
//   everything else and only while the budget lasts.
// - The local-Magento specs run only when the diff touches what talks to Magento (magento/, the
//   Magento client, GraphQL documents or the schema, a local-Magento spec, or a helper the specs
//   import from tests/e2e/support/, #714); otherwise the specs the diff reaches are deferred.
// - The performance checks the diff selects run their bundle budgets (`test:design --bytes-only`)
//   whatever the budget, as the static checks do; the lab timing budgets are deferred to the
//   release check.
//
// Modes: "commit" (no suites), "pr" (the budget, for every change), "ci" (CI's design job on a pull
// request or a push: the smoke set for a shared foundation, then CI_DESIGN_BUDGET_MS; D-142),
// "release" (everything, the lab included).

import { existsSync } from "node:fs";
import path from "node:path";

import {
  boardRoots,
  checkRoots,
  depths,
  GENERATED,
  mainBoards,
  runnable,
} from "../design/targets.mjs";
import { estimate } from "./timings.mjs";

/** Distance of a candidate nothing in the graph connects to the diff (a rule selected it). */
export const FAR = 99;

/** Why the diff makes the local-Magento specs eligible in a pull request, or null (D-109). */
export function talksToMagento(changes, graph) {
  for (const change of changes) {
    if (change.startsWith("magento/") && !change.endsWith(".md"))
      return `Magento's code (${change})`;
    if (!change.startsWith("storefront/")) continue;
    const file = change.slice("storefront/".length);
    if (file.startsWith("lib/magento/")) return `the Magento client (${file})`;
    if (file === "schema.graphql" || GENERATED.test(file)) return `the GraphQL schema (${file})`;
    if (file.startsWith("tests/e2e/magento/")) return `a local-Magento spec (${file})`;
    // A helper is part of the specs that import it, and CI runs none of the local-Magento ones.
    if (file.startsWith("tests/e2e/support/")) return `the specs' support files (${file})`;
    if (/\bgraphql\(\s*(\/\*[^*]*\*\/\s*)?`/.test(graph.text.get(file) ?? ""))
      return `a GraphQL document (${file})`;
  }
  return null;
}

/** Changed storefront files with the distance penalty they start from (a recording: its senders). */
function sources(changes, graph) {
  const out = [];
  for (const change of changes) {
    if (!change.startsWith("storefront/")) continue;
    const file = change.slice("storefront/".length);
    const recording = file.match(/^tests\/fixtures\/origin\/([^/]+)\//);
    if (recording) {
      const operation = new RegExp(`\\b(query|mutation)\\s+${recording[1]}\\b`);
      for (const [source, text] of graph.text)
        if (!GENERATED.test(source) && operation.test(text)) out.push([source, 1]);
      continue;
    }
    out.push([file, 0]);
  }
  return out;
}

function distanceFrom(depthMap, starts) {
  let best = FAR;
  for (const [file, penalty] of starts) {
    const depth = depthMap.get(file);
    if (depth !== undefined) best = Math.min(best, depth + penalty);
  }
  return best;
}

/** The schemes a board is tested in (tests/design/support/design.ts's schemesOf). */
export function schemesOf(entry, app) {
  const dir = path.join(
    app,
    "design/reference",
    entry.page,
    entry.board.replace(/\.dc\.html$/, ""),
  );
  const dark = existsSync(path.join(dir, "dark/layout.json"));
  return dark && entry.theme === "light" ? ["light", "dark"] : [entry.theme];
}

/** A board's cost (ms) in `schemes`, with its interactions. */
function boardCost(timings, entry, schemes) {
  const regions = entry.status === "active" ? schemes : [];
  return (
    regions.reduce((sum, scheme) => sum + estimate(timings, `design:${entry.board}:${scheme}`), 0) +
    (entry.interactions?.length ? estimate(timings, `design:${entry.board}:interactions`) : 0)
  );
}

const STEPS = { fixtures: "e2e-fixtures", design: "design", magento: "e2e-magento" };

/**
 * The candidates of a run: { step, id, arg, label, ms, distance, smoke, why }, and the items
 * deferred by rule (not by the budget): { step, id, label, ms, reason }.
 */
export function candidates({
  mode,
  changes,
  graph,
  manifest,
  design,
  e2e,
  closures,
  timings,
  app,
  magento = talksToMagento(changes, graph),
}) {
  const items = [];
  const deferred = [];
  const starts = sources(changes, graph);
  const specDistance = new Map(
    closures.map(({ spec, roots }) => [spec, distanceFrom(depths(graph, roots), starts)]),
  );
  for (const target of e2e.specs) {
    const distance = specDistance.get(target.spec) ?? FAR;
    for (const project of target.projects) {
      const step = project === "magento" ? STEPS.magento : STEPS.fixtures;
      const item = {
        step,
        id: `${project}:${target.spec}`,
        arg: target.spec,
        label: target.spec.replace(/^tests\/e2e\//, ""),
        ms: estimate(timings, `e2e:${project}:${target.spec}`),
        distance,
        why: target.why[0],
      };
      if (project === "magento" && mode === "pr" && !magento)
        deferred.push({
          ...item,
          reason: "a local-Magento spec: the diff touches nothing that talks to Magento",
        });
      else items.push(item);
    }
  }

  const boards = new Map(runnable(manifest.BOARDS).map((entry) => [entry.board, entry]));
  const mains = new Set(mainBoards(manifest.BOARDS).map((entry) => entry.board));
  // A pull request never runs every board, here or in CI's design job (D-142): a shared foundation
  // runs the smoke set, and every board runs nightly.
  const foundation = new Set(mode === "pr" || mode === "ci" ? (design.foundation ?? []) : []);
  for (const selection of design.boards ?? []) {
    const entry = boards.get(selection.board);
    if (!entry) continue;
    let distance;
    try {
      distance = distanceFrom(depths(graph, boardRoots(graph, entry)), starts);
    } catch {
      distance = FAR;
    }
    // A reference or manifest change names the board itself.
    if (selection.why.some((why) => why.startsWith("manifest:") || why.startsWith("references of")))
      distance = 0;
    const schemes = schemesOf(entry, app);
    const base = { step: STEPS.design, why: selection.why[0] };
    const onlyFoundation =
      foundation.size > 0 && selection.changes.every((change) => foundation.has(change));
    if (!onlyFoundation) {
      items.push({
        ...base,
        id: entry.board,
        arg: entry.board,
        label: entry.board,
        ms: boardCost(timings, entry, schemes),
        distance,
      });
      continue;
    }
    const reason = `shared foundation (${selection.why[0]}): each page's main board, light only`;
    const smokeScheme = schemes.includes("light") ? "light" : schemes[0];
    if (mains.has(entry.board)) {
      items.push({
        ...base,
        id: `${entry.board}@${smokeScheme}`,
        arg: `${entry.board}@${smokeScheme}`,
        label: `${entry.board} (${smokeScheme})`,
        ms: boardCost(timings, entry, [smokeScheme]),
        distance,
        smoke: true,
      });
      for (const scheme of schemes.filter((s) => s !== smokeScheme)) {
        const item = {
          ...base,
          id: `${entry.board}@${scheme}`,
          label: `${entry.board} (${scheme})`,
          ms: estimate(timings, `design:${entry.board}:${scheme}`),
        };
        if (selection.own)
          items.push({
            ...item,
            arg: `${entry.board}@${scheme}`,
            distance,
            last: true,
            // Never the dark scheme alone.
            needs: `${entry.board}@${smokeScheme}`,
          });
        else deferred.push({ ...item, reason });
      }
    } else {
      const item = {
        ...base,
        id: entry.board,
        label: entry.board,
        ms: boardCost(timings, entry, schemes),
      };
      if (selection.own) items.push({ ...item, arg: entry.board, distance, last: true });
      else deferred.push({ ...item, reason });
    }
  }
  for (const { name, why } of design.performance ?? []) {
    const check = manifest.PERFORMANCE.find((candidate) => candidate.name === name);
    let distance = FAR;
    try {
      if (check) distance = distanceFrom(depths(graph, checkRoots(graph, check)), starts);
    } catch {
      // An unplaced route: the rule selected it.
    }
    items.push({
      step: STEPS.design,
      id: `bytes:${name}`,
      arg: name,
      performance: true,
      required: true,
      label: `bundle bytes of ${name}`,
      ms: estimate(timings, `bytes:${name}`),
      distance,
      why: why[0],
    });
    if (mode !== "release")
      deferred.push({
        step: STEPS.design,
        id: `lab:${name}`,
        label: `lab timing budgets of ${name}`,
        ms: estimate(timings, `lab:${name}`),
        reason: "the lab timing budgets run in the release check",
      });
  }
  return { items, deferred };
}

/**
 * The order the budget takes candidates in: closest to the diff first, the cheaper among equals;
 * a `last` item only once every other was considered, so it never takes another's place.
 */
export function order(items) {
  const last = (item) => (item.last ? 1 : 0);
  return [...items].sort(
    (a, b) =>
      last(a) - last(b) || a.distance - b.distance || a.ms - b.ms || a.id.localeCompare(b.id),
  );
}

/**
 * Fits `items` into `budgetMs`: `fixedMs` is what runs anyway (the static checks, the unit tests,
 * forced steps), `started` the test steps that run anyway (whose overhead is in `fixedMs`), and
 * `overheads` each test step's overhead, paid with its first item. Takes the items in order() while
 * the estimate fits and defers the rest (a `required` item is always taken); with no budget (`budgetMs` Infinity) takes everything.
 */
export function fit(items, { budgetMs, fixedMs, overheads, started = [] }) {
  const running = new Set(started);
  let total = fixedMs;
  const taken = [];
  const deferred = [];
  const take = (item) => {
    total += item.ms + (running.has(item.step) ? 0 : (overheads[item.step] ?? 0));
    running.add(item.step);
    taken.push(item);
  };
  // Required items (the bundle budgets) run whatever the budget, like the static checks.
  const ordered = order(items);
  for (const item of ordered) if (item.required) take(item);
  for (const item of ordered) {
    if (item.required) continue;
    const marginal = item.ms + (running.has(item.step) ? 0 : (overheads[item.step] ?? 0));
    const alone = item.needs && !taken.some((other) => other.id === item.needs);
    if (!alone && total + marginal <= budgetMs) take(item);
    else deferred.push({ ...item, reason: "over the time budget" });
  }
  return { taken, deferred, totalMs: total };
}

/** One line for the check table: "3 specs (header.spec.ts: components/x.tsx; +2 more)". */
export function describeItems(items, noun) {
  if (!items.length) return "";
  const first = items[0];
  const count = `${items.length} ${noun}${items.length === 1 ? "" : "s"}`;
  return `${count} (${first.label}: ${first.why ?? "selected"}${items.length > 1 ? `; +${items.length - 1} more` : ""})`;
}
