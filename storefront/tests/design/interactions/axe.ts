import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";

// axe (spec 11, section 5.4; spec 07 check 2): the serious and critical violations inside the given
// parts of the page, one line per node. Run on each region of a board's state (boards.spec.ts) and
// on each interaction's end state (interactions.spec.ts, end-states.ts).

export async function axeFailures(page: Page, include: string[]): Promise<string[]> {
  const builder = new AxeBuilder({ page });
  for (const selector of include) builder.include(selector);
  const results = await builder.analyze();
  return results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .flatMap((violation) =>
      violation.nodes.map(
        (node) => `${violation.id} (${violation.impact}): ${node.target.join(" ")}`,
      ),
    );
}
