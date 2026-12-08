import { describe, expect, it } from "vitest";

import {
  heavyJobIn,
  heavyJobOf,
  isHarness,
  isNextDev,
  orphanedServersIn,
  parsePs,
} from "../../scripts/local-checks/busy.mjs";

// scripts/local-checks/busy.mjs (#302): check:local's wait counts a process by what it runs, never
// by a heavy job's name in a shell's or a waiter's text. The command lines of real jobs are as
// `ps -axww -o args=` showed them on the owner's Mac on 2026-11-25 (Next.js 16.4.6, Playwright
// 1.65.1), with the home folder shortened.

const repo = "/Users/me/Projects/M2 Next.js";
const tree = `${repo}/.claude/worktrees/a`;
const node = "/Users/me/.nvm/versions/node/v24.20.0/bin/node";
const pnpmNext =
  "node_modules/.bin/../.pnpm/next@16.4.6_@babel+core@7.29.13_@playwright+test@1.65.1_@types+node@24.19.2_react-dom@19.3.0_react@19.3.0__react@19.3.0/node_modules/next/dist/bin/next";
// The Playwright runner of a design run in a worktree (its parent is scripts/e2e.mjs).
const runner = `node ${tree}/storefront/node_modules/.bin/../.pnpm/@playwright+test@1.65.1/node_modules/@playwright/test/cli.js test --project=design tests/design/boards.spec.ts --workers=1 --reporter=list,json`;
const zsh = (script: string) =>
  `/bin/zsh -c source /Users/me/.claude/shell-snapshots/snapshot-zsh-1.sh 2>/dev/null || true && eval '${script}' < /dev/null && pwd -P >| /var/folders/x/claude-1-cwd`;

describe("heavyJobOf", () => {
  it.each([
    // Next.js retitles a running build (next/dist/cli/next-build.js) and every server
    // (next/dist/server/lib/start-server.js); `ps` pads the title with spaces.
    ["next-build (v16.4.6)", "next build"],
    ["next-server (v16.4.6)    ", "next-server"],
    // A build's first moments, before it retitles itself.
    [`node ${tree}/storefront/${pnpmNext} build`, "next build"],
    [
      `${node} -r ./trace.cjs ${repo}/storefront/node_modules/next/dist/bin/next build`,
      "next build",
    ],
    [runner, "playwright test"],
    [`${node} --enable-source-maps scripts/design-export.mjs --page home`, "design-export"],
    ["/Users/me/.rd/bin/docker pull mcr.microsoft.com/playwright:v1.65.1-noble", "docker pull"],
    [
      "/Users/me/.rd/bin/docker compose exec -T php php -d memory_limit=-1 vendor/bin/phpunit -c dev/tests/unit/phpunit.xml.dist app/code/Shubo/Content",
      "phpunit",
    ],
    [
      "/Users/me/.docker/cli-plugins/docker-compose compose exec php sh -c cd dev/tests/integration && exec php -d memory_limit=-1 ../../../vendor/bin/phpunit -c phpunit.shubo.xml.dist sh",
      "phpunit",
    ],
    [`/bin/bash ${repo}/magento/cli/test unit`, "magento tests"],
    ["php -d memory_limit=-1 vendor/bin/phpunit -c dev/tests/unit/phpunit.xml.dist", "phpunit"],
    ["php -d memory_limit=-1 ../../../vendor/bin/phpunit -c phpunit.shubo.xml.dist", "phpunit"],
  ])("counts %s", (command, kind) => {
    expect(heavyJobOf(command, repo)).toBe(kind);
  });

  it.each([
    // The deadlock of 2026-11-24: a coordinator's waiter and check:local's wrapper shell.
    zsh('until ! pgrep -f "scripts/design.mjs"; do sleep 15; done'),
    zsh('until ! pgrep -fl "next build|playwright|design-export"; do sleep 30; done'),
    zsh(`cd "${tree}/storefront" && corepack pnpm check:local --base origin/main`),
    zsh(`cd "${tree}/storefront" && corepack pnpm test:e2e --origin=fixtures`),
    "pgrep -fl next build|playwright|design-export",
    "pgrep -f next build|next-server|@playwright/test/cli.js test |phpunit|design-export|docker pull",
    "sh -c until ! pgrep -f phpunit; do sleep 10; done",
    // Not heavy: their own children are what runs.
    `${node} /Users/me/.cache/node/corepack/v1/pnpm/12.0.0/bin/pnpm.cjs test:e2e --origin=fixtures`,
    `${node} scripts/check-local.mjs --base origin/main`,
    // The editor extension's Playwright server and a dev server's parent stay up all day.
    `${node} storefront/node_modules/.pnpm/@playwright+test@1.65.1/node_modules/@playwright/test/cli.js test-server -c storefront/playwright.config.ts`,
    `node ${tree}/storefront/${pnpmNext} dev --port 3100`,
    "next-render-worker-app",
    `${node} -e require("next/dist/bin/next")`,
    "php -d memory_limit=-1 bin/magento cache:clean",
    "/Users/me/.rd/bin/docker ps --filter name=m2-design",
    "grep phpunit",
    "",
  ])("does not count %s", (command) => {
    expect(heavyJobOf(command, repo)).toBeNull();
  });
});

describe("heavyJobIn", () => {
  const cwds = new Map<number, string>([
    [10, `${tree}/storefront`],
    [11, `${tree}/storefront`],
    [20, `${tree}/storefront`],
    [21, `${tree}/storefront`],
    [30, "/Users/me/projects/other-app/apps/web"],
    [40, `${tree}/storefront`],
  ]);
  const find = (output: string, self = 1) =>
    heavyJobIn(parsePs(output), { repository: repo, self, cwdOf: (pid: number) => cwds.get(pid) });

  it("lets two waiters and check:local's shell run side by side (the #302 deadlock)", () => {
    const output = [
      `   10     1 ${zsh('until ! pgrep -f "scripts/design.mjs"; do sleep 15; done')}`,
      `   11    10 sleep 15`,
      `   20     1 ${zsh(`cd "${tree}/storefront" && corepack pnpm check:local`)}`,
      `   21    20 ${node} scripts/check-local.mjs`,
    ].join("\n");
    expect(find(output, 21)).toBeNull();
  });

  it("finds a build in this repository, not another project's or a dev server", () => {
    const output = [
      `   30     1 ${node} /Users/me/projects/other-app/node_modules/next/dist/bin/next build`,
      `   40     1 node ${tree}/storefront/${pnpmNext} dev`,
      `   41    40 next-server (v16.4.6)`,
    ].join("\n");
    cwds.set(41, `${tree}/storefront`);
    expect(find(output)).toBeNull();
    const building = `${output}\n   42    21 next-server (v16.4.6)\n   21     1 ${node} scripts/e2e.mjs`;
    cwds.set(42, `${tree}/storefront`);
    expect(find(building)).toBe("pid 42 next-server (v16.4.6)");
  });

  it("tells `next dev`'s parent by its script and argument, not by the words in its text", () => {
    expect(isNextDev(`node ${repo}/storefront/${pnpmNext} dev`, repo)).toBe(true);
    expect(isNextDev(`node ${tree}/storefront/${pnpmNext} dev --port 3100`, repo)).toBe(true);
    expect(isNextDev(zsh(`cd "${tree}/storefront" && corepack pnpm next start`), repo)).toBe(false);
    expect(isNextDev(`${node} /Users/me/dev/next-tools/serve.mjs`, repo)).toBe(false);
    expect(isNextDev(`node ${tree}/storefront/${pnpmNext} start`, repo)).toBe(false);
  });

  it("counts `next start` and the Playwright runner's server, whatever their parent's text says", () => {
    const output = [
      // A Bash-tool shell whose text ends in `next start' < /dev/null`.
      `   60     1 ${zsh(`cd "${tree}/storefront" && corepack pnpm next start`)}`,
      `   61    60 next-server (v16.4.6)    `,
    ].join("\n");
    cwds.set(61, `${tree}/storefront`);
    expect(find(output)).toBe("pid 61 next-server (v16.4.6)    ");
    const design = [
      `   70     1 ${node} ${tree}/storefront/scripts/e2e.mjs --origin=fixtures --project=design`,
      `   71    70 ${runner}`,
      `   72    71 next-server (v16.4.6)    `,
    ].join("\n");
    expect(find(design)).toBe(`pid 71 ${runner}`);
    cwds.set(80, `${tree}/storefront`);
    expect(find("   80     1 next-build (v16.4.6)")).toBe("pid 80 next-build (v16.4.6)");
  });

  it("skips its own process", () => {
    const output = `   50     1 ${node} ${repo}/storefront/node_modules/next/dist/bin/next build`;
    expect(find(output, 50)).toBeNull();
    expect(find(output)).toMatch(/^pid 50 /);
  });
});

// #372: the orphan of 2026-11-26, a `next-server` left with parent 1 by a check stopped with a
// `pkill`, as `ps -axww -o pid=,ppid=,args=` lists it.
describe("orphaned servers", () => {
  const app = `${tree}/storefront`;
  const other = `${repo}/.claude/worktrees/b/storefront`;
  const cwds = new Map<number, string>([
    [90, app],
    [91, app],
    [92, other],
    [93, app],
    [94, other],
    [95, "/Users/me/projects/other-app/apps/web"],
  ]);
  const cwdOf = (pid: number) => cwds.get(pid);
  const orphan = "   90     1 next-server (v16.4.6)    ";
  const options = (self = 4242) => ({ repository: repo, self, cwdOf });

  it("does not count a next-server with parent 1 and no check in its folder, and names it", () => {
    const output = [orphan, `   92     1 ${node} ${other}/scripts/check-local.mjs`].join("\n");
    expect(heavyJobIn(parsePs(output), options())).toBeNull();
    expect(orphanedServersIn(parsePs(output), options())).toEqual([{ pid: 90, cwd: app }]);
  });

  it("counts it while a check still runs in its folder", () => {
    const e2e = `   91     1 ${node} scripts/e2e.mjs --origin=fixtures`;
    expect(heavyJobIn(parsePs(`${orphan}\n${e2e}`), options())).toBe(
      "pid 90 next-server (v16.4.6)    ",
    );
    const byPath = `   93     1 ${node} ${app}/scripts/design.mjs --page home`;
    cwds.set(93, "/");
    expect(orphanedServersIn(parsePs(`${orphan}\n${byPath}`), options())).toEqual([]);
    cwds.set(93, app);
  });

  it("does not let the asking check, run again in the same folder, keep its predecessor's orphan alive", () => {
    const output = [
      orphan,
      `   93     1 ${zsh(`cd "${app}" && corepack pnpm check:local`)}`,
      `   91    93 ${node} scripts/check-local.mjs --base origin/main`,
    ].join("\n");
    expect(heavyJobIn(parsePs(output), options(91))).toBeNull();
    // Seen from another session, that check is a live harness in the folder.
    expect(orphanedServersIn(parsePs(output), options(4242))).toEqual([]);
  });

  it("leaves a server with a live parent, another project's, and a plain server alone", () => {
    const parented = `   94    92 next-server (v16.4.6)\n   92     1 ${node} scripts/e2e.mjs`;
    expect(orphanedServersIn(parsePs(parented), options())).toEqual([]);
    expect(heavyJobIn(parsePs(parented), options())).toBe("pid 94 next-server (v16.4.6)");
    expect(orphanedServersIn(parsePs("   95     1 next-server (v16.4.6)"), options())).toEqual([]);
    expect(orphanedServersIn(parsePs(`   90     1 ${node} server.js`), options())).toEqual([]);
  });

  it.each([
    [`${node} scripts/check-local.mjs --commit`, true],
    [`${node} ${app}/scripts/e2e.mjs --origin=fixtures`, true],
    [`node scripts/design.mjs --board Home`, true],
    [`${node} --enable-source-maps scripts/design-export.mjs`, true],
    [runner, true],
    [zsh("corepack pnpm check:local"), false],
    ["next-server (v16.4.6)", false],
    [`${node} scripts/check-rules.mjs`, false],
  ])("isHarness(%s) is %s", (command, expected) => {
    expect(isHarness(command, repo)).toBe(expected);
  });
});
