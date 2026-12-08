import {
  assertFixtureOrigin,
  expect,
  newContext,
  record,
  selectedBoards,
  settle,
  test,
} from "./support/design";
import { axeFailures } from "./interactions/axe";
import { BLOCK_REPORTS } from "./interactions/blocks";
import { describeAnimations, drawerReport } from "./interactions/drawers";
import { END_STATES } from "./interactions/end-states";
import { galleryReport } from "./interactions/gallery";
import { menuReport, MENUS } from "./interactions/menus";
import { morphReport } from "./interactions/morph";
import { paletteReport } from "./interactions/palette";

// The named interactions boards imply (spec 11, section 5.3), from the manifest's `interactions`.
// They run for every board that lists one, active or pending, since the motion they check is the
// design system's, not a picture: the sheets (drawers.ts), the mega menu (menus.ts) and the
// full-screen gallery (gallery.ts), the command palette (palette.ts), the CMS blocks that move or
// open (blocks.ts: the BrandStrip, the carousel's arrows, the FAQ) and the card-to-product morph
// (morph.ts). Each also runs axe on its end state (end-states.ts; spec 11 section 5.4), once, in the
// board's scheme under reduced motion, so nothing is caught halfway.

for (const entry of selectedBoards()) {
  for (const interaction of entry.interactions ?? []) {
    test.describe(`${entry.board} (${entry.title}) › ${interaction.name}`, () => {
      for (const reduced of [false, true]) {
        const label = reduced ? "reduced motion" : "motion";
        test(`${label} against the tokens`, async ({ browser }, testInfo) => {
          const status = reduced
            ? (interaction.reducedMotion ?? interaction.status)
            : interaction.status;
          if (status === "expected-fail") {
            test.fail(true, `${interaction.name} is owned by #${interaction.issue}`);
          }
          assertFixtureOrigin(entry);
          const context = await newContext(browser, testInfo, {
            ...interaction.viewport,
            scheme: entry.theme,
            reducedMotion: reduced ? "reduce" : "no-preference",
            prefetch: interaction.prefetch ?? false,
          });
          try {
            const page = await context.newPage();
            await page.goto(interaction.route);
            await settle(page);
            const run =
              interaction.name in BLOCK_REPORTS
                ? BLOCK_REPORTS[interaction.name as keyof typeof BLOCK_REPORTS]
                : interaction.name in MENUS
                  ? menuReport
                  : interaction.name === "full-screen-gallery"
                    ? galleryReport
                    : interaction.name === "search-palette"
                      ? paletteReport
                      : interaction.name === "product-morph"
                        ? morphReport
                        : drawerReport;
            const report = await run(page, interaction.name, reduced).catch((error: Error) => ({
              open: [],
              close: [],
              failures: [`the check failed: ${error.message}`],
            }));
            record({
              board: entry.board,
              title: entry.title,
              region: interaction.name,
              check: label,
              status,
              ...(status === "expected-fail" ? { expectedFail: interaction.issue } : {}),
              pass: report.failures.length === 0,
              details: [
                ...describeAnimations("open", report.open),
                ...describeAnimations("close", report.close),
                ...report.failures.map((failure) => `FAIL ${failure}`),
              ],
            });
            expect(report.failures, `${interaction.name} ${label}`).toEqual([]);
          } finally {
            await context.close();
          }
        });
      }
      test("axe on the end state", async ({ browser }, testInfo) => {
        const status = interaction.axe ?? "enforced";
        if (status === "expected-fail") {
          test.fail(true, `${interaction.name}'s end state is owned by #${interaction.axeIssue}`);
        }
        assertFixtureOrigin(entry);
        const context = await newContext(browser, testInfo, {
          ...interaction.viewport,
          scheme: entry.theme,
          reducedMotion: "reduce",
          prefetch: interaction.prefetch ?? false,
        });
        try {
          const page = await context.newPage();
          await page.goto(interaction.route);
          await settle(page);
          const failures = await (async () => {
            const reach = END_STATES[interaction.name];
            if (!reach)
              return [`no end state named ${interaction.name} (interactions/end-states.ts)`];
            const include = await reach(page);
            await settle(page);
            return axeFailures(page, include);
          })().catch((error: Error) => [`the check failed: ${error.message}`]);
          record({
            board: entry.board,
            title: entry.title,
            region: interaction.name,
            check: "axe on the end state",
            status,
            ...(status === "expected-fail" ? { expectedFail: interaction.axeIssue } : {}),
            pass: failures.length === 0,
            details: failures.map((failure) => `FAIL ${failure}`),
          });
          expect(failures, `${interaction.name} end state axe`).toEqual([]);
        } finally {
          await context.close();
        }
      });
    });
  }
}
