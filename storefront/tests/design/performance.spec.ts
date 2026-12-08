import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Browser, Page, TestInfo } from "@playwright/test";

import { BUDGETS, LAB, PERFORMANCE, budgetsFor } from "@/design/manifest";
import type { BudgetName, PerformanceCheck } from "@/design/manifest";
import { en } from "@/messages/en";

import { expect, newContext, OUT, record, settle, test } from "./support/design";
import { DRAWERS } from "./interactions/drawers";
import { markAnimations, propertyFailures, runningAnimations } from "./interactions/motion";
import type { RunningAnimation } from "./interactions/motion";

// The lab performance checks (spec 11, section 5.7): each page at 390 px with Lighthouse's mobile
// conditions applied through the DevTools protocol (150 ms round trip, 1.6 Mbps down, 750 kbps up,
// CPU 4× slower), cold loads, the median of three. One check per budget, so one budget can be
// expected to fail (the manifest's `expectedFail`, with its issue) while the rest are enforced.
//
// DESIGN_LAB=bytes (`test:design --bytes-only`, check:local's pull request check, D-109) runs only
// the bundle budgets (jsBytes, cssBytes), from one cold load without throttling or interaction: the
// encoded bytes of the first load do not depend on the network's or the CPU's speed. The timing
// budgets run in the release check.
//
// DESIGN_BUDGETS (JSON) lowers budgets for one run, to show a check fails below today's value;
// it can never raise one (a budget is changed only by a decision entry, D-092).

function budgets(check: PerformanceCheck): typeof BUDGETS {
  const own = budgetsFor(check.route);
  const overrides = JSON.parse(process.env.DESIGN_BUDGETS || "{}") as Partial<typeof BUDGETS>;
  for (const [name, value] of Object.entries(overrides)) {
    const budget = own[name as BudgetName];
    if (budget === undefined) throw new Error(`DESIGN_BUDGETS: no budget named ${name}`);
    if (!(Number(value) < budget))
      throw new Error(`DESIGN_BUDGETS may only lower a budget (${name})`);
  }
  return { ...own, ...overrides };
}

const BYTES_ONLY = process.env.DESIGN_LAB === "bytes";
const BYTE_BUDGETS: BudgetName[] = ["jsBytes", "cssBytes"];

type Run = {
  lcpMs: number;
  tbtMs: number;
  cls: number;
  jsBytes: number;
  cssBytes: number;
  interactionLongTaskMs: number;
  interactionMs: number;
  interactionCls: number;
  shiftSources: string[];
  animations: RunningAnimation[];
};

const OBSERVE = () => {
  const store = {
    lcp: 0,
    fcp: 0,
    longTasks: [] as { start: number; duration: number }[],
    shifts: [] as { time: number; value: number; sources: string[] }[],
    events: [] as { start: number; duration: number }[],
  };
  (window as unknown as { __lab: typeof store }).__lab = store;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) store.lcp = entry.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      if (entry.name === "first-contentful-paint") store.fcp = entry.startTime;
  }).observe({ type: "paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      store.longTasks.push({ start: entry.startTime, duration: entry.duration });
  }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
    })[]) {
      if (entry.hadRecentInput) continue;
      const sources = (
        (entry as unknown as { sources?: { node?: Node | null }[] }).sources ?? []
      ).map(({ node }) => {
        if (!(node instanceof Element)) return node?.nodeName ?? "?";
        const slot = node.getAttribute("data-slot");
        return `${node.tagName.toLowerCase()}${slot ? `[data-slot=${slot}]` : ""}${node.className && typeof node.className === "string" ? `.${node.className.split(/\s+/).slice(0, 3).join(".")}` : ""}`;
      });
      store.shifts.push({ time: entry.startTime, value: entry.value, sources });
    }
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & { interactionId?: number })[]) {
      if (entry.interactionId)
        store.events.push({ start: entry.startTime, duration: entry.duration });
    }
  }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
};

type Lab = {
  lcp: number;
  fcp: number;
  longTasks: { start: number; duration: number }[];
  shifts: { time: number; value: number; sources: string[] }[];
  events: { start: number; duration: number }[];
};

const readLab = (page: Page) => page.evaluate(() => (window as unknown as { __lab: Lab }).__lab);

/** The interaction measured after load, by the name in the manifest. */
async function interact(page: Page, name: string) {
  if (name in DRAWERS) {
    const drawer = DRAWERS[name]!;
    await drawer.trigger(page).click();
    await drawer.dialog(page).waitFor({ state: "visible" });
    return;
  }
  if (name === "product-option") {
    await page
      .locator('[data-slot="product-option"][data-option="size"]:visible [data-value]:visible')
      .filter({ hasNot: page.locator('[data-state="sold-out"]') })
      .first()
      .click();
    return;
  }
  throw new Error(`no interaction named ${name} (${en.header.menu})`);
}

async function measure(
  browser: Browser,
  testInfo: TestInfo,
  check: PerformanceCheck,
): Promise<Run> {
  const context = await newContext(browser, testInfo, {
    ...LAB.viewport,
    scheme: "light",
    reducedMotion: "no-preference",
  });
  try {
    await context.addInitScript(OBSERVE);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    if (!BYTES_ONLY) {
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: LAB.latencyMs,
        downloadThroughput: LAB.downloadBitsPerSecond / 8,
        uploadThroughput: LAB.uploadBitsPerSecond / 8,
      });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: LAB.cpuSlowdown });
    }
    const types = new Map<string, string>();
    let jsBytes = 0;
    let cssBytes = 0;
    cdp.on("Network.responseReceived", (event) => types.set(event.requestId, event.type));
    cdp.on("Network.loadingFinished", (event) => {
      const type = types.get(event.requestId);
      if (type === "Script") jsBytes += event.encodedDataLength;
      if (type === "Stylesheet") cssBytes += event.encodedDataLength;
    });
    await page.goto(check.route);
    await settle(page);
    // A quiet second, so late long tasks of hydration are counted.
    await page.waitForTimeout(1000);
    const loaded = await readLab(page);
    const firstLoad = { jsBytes, cssBytes };
    if (BYTES_ONLY) {
      return {
        lcpMs: 0,
        tbtMs: 0,
        cls: 0,
        ...firstLoad,
        interactionLongTaskMs: 0,
        interactionMs: 0,
        interactionCls: 0,
        shiftSources: [],
        animations: [],
      };
    }
    const mark = await page.evaluate(() => performance.now());
    await markAnimations(page);
    await interact(page, check.interaction);
    const animations = await runningAnimations(page, undefined, undefined, { since: true });
    await settle(page);
    await page.waitForTimeout(500);
    const after = await readLab(page);
    const tbt = loaded.longTasks
      .filter((task) => task.start >= loaded.fcp)
      .reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0);
    const during = after.longTasks.filter((task) => task.start >= mark);
    return {
      lcpMs: loaded.lcp,
      tbtMs: tbt,
      cls: loaded.shifts.reduce((sum, shift) => sum + shift.value, 0),
      jsBytes: firstLoad.jsBytes,
      cssBytes: firstLoad.cssBytes,
      interactionLongTaskMs: Math.max(0, ...during.map((task) => task.duration)),
      interactionMs: Math.max(
        0,
        ...after.events.filter((event) => event.start >= mark).map((event) => event.duration),
      ),
      interactionCls: after.shifts
        .filter((shift) => shift.time >= mark)
        .reduce((sum, shift) => sum + shift.value, 0),
      shiftSources: after.shifts.map(
        (shift) =>
          `${shift.time >= mark ? "interaction" : "load"} shift ${shift.value.toFixed(4)} at ${Math.round(shift.time)} ms: ${shift.sources.join(", ")}`,
      ),
      animations,
    };
  } finally {
    await context.close();
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

const UNITS: Record<BudgetName, (value: number) => string> = {
  lcpMs: (v) => `${Math.round(v)} ms`,
  tbtMs: (v) => `${Math.round(v)} ms`,
  interactionLongTaskMs: (v) => `${Math.round(v)} ms`,
  interactionMs: (v) => (v === 0 ? "under 16 ms" : `${Math.round(v)} ms`),
  cls: (v) => v.toFixed(4),
  jsBytes: (v) => `${(v / 1024).toFixed(1)} KB`,
  cssBytes: (v) => `${(v / 1024).toFixed(1)} KB`,
};

// `test:design --performance <name>` (DESIGN_PERFORMANCE) narrows the run to those checks.
const selected = (process.env.DESIGN_PERFORMANCE ?? "").split(",").filter(Boolean);
for (const check of PERFORMANCE.filter((c) => !selected.length || selected.includes(c.name))) {
  test.describe(`performance › ${check.name} (${check.route})`, () => {
    const runs: Run[] = [];

    // Measured once per run: a failing check restarts the worker, which would measure again.
    const cache = path.join(OUT, `performance-${check.name}${BYTES_ONLY ? "-bytes" : ""}.json`);
    test.beforeAll(async ({ browser }, testInfo) => {
      test.setTimeout(300_000);
      if (existsSync(cache)) {
        runs.push(...(JSON.parse(readFileSync(cache, "utf8")) as Run[]));
        return;
      }
      for (let i = 0; i < (BYTES_ONLY ? 1 : LAB.runs); i++)
        runs.push(await measure(browser, testInfo, check));
      mkdirSync(OUT, { recursive: true });
      writeFileSync(cache, JSON.stringify(runs));
    });

    const value = (name: BudgetName | "cls"): number => {
      if (name === "cls") return median(runs.map((run) => Math.max(run.cls, run.interactionCls)));
      return median(runs.map((run) => run[name]));
    };

    for (const name of (Object.keys(BUDGETS) as BudgetName[]).filter(
      (budget) => !BYTES_ONLY || BYTE_BUDGETS.includes(budget),
    )) {
      test(name, () => {
        const issue = check.expectedFail?.[name];
        if (issue) test.fail(true, `${check.name} ${name} is owned by #${issue}`);
        const budget = budgets(check)[name];
        const measured = value(name);
        const pass = measured <= budget;
        record({
          board: `performance-${check.name}`,
          title: `${check.name} (${check.route}), interaction ${check.interaction}`,
          check: name,
          status: issue ? "expected-fail" : "enforced",
          ...(issue ? { expectedFail: issue } : {}),
          pass,
          details: [
            ...(name === "cls" ? [...new Set(runs.flatMap((run) => run.shiftSources))] : []),
            `median ${UNITS[name](measured)} against ${UNITS[name](budget)}; runs ${runs
              .map((run) =>
                UNITS[name](name === "cls" ? Math.max(run.cls, run.interactionCls) : run[name]),
              )
              .join(", ")}`,
          ],
        });
        expect(
          measured,
          `${check.name} ${name}: ${UNITS[name](measured)} > ${UNITS[name](budget)}`,
        ).toBeLessThanOrEqual(budget);
      });
    }

    // The interaction's animations are measured only with the interaction: the release check.
    test("animations", () => {
      test.skip(BYTES_ONLY, "bundle budgets only (DESIGN_LAB=bytes)");
      const issue = check.expectedFail?.animations;
      if (issue) test.fail(true, `${check.name} animations are owned by #${issue}`);
      const failures = [...new Set(runs.flatMap((run) => propertyFailures(run.animations)))];
      record({
        board: `performance-${check.name}`,
        title: `${check.name} (${check.route}), interaction ${check.interaction}`,
        check: "animations",
        status: issue ? "expected-fail" : "enforced",
        ...(issue ? { expectedFail: issue } : {}),
        pass: failures.length === 0,
        details: failures.length
          ? failures
          : [`${runs[0]?.animations.length ?? 0} animations, compositor-only`],
      });
      expect(failures).toEqual([]);
    });
  });
}
