import { readFileSync } from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";

// Motion against the design system's tokens (spec 11, section 5.3): every running animation and
// transition, read through document.getAnimations(), has the duration and easing the tokens give
// it; transitions name their properties; and only compositor-friendly properties move (spec 11,
// section 5.7: colour transitions on hover, focus and press are allowed).

const TOKENS = JSON.parse(
  readFileSync(path.join(process.cwd(), "design/source/design-system/tokens.json"), "utf8"),
);

function token(group: string, name: string): string {
  return TOKENS[group].tokens.find((entry: { name: string }) => entry.name === name).value;
}

export const MOTION = {
  fast: Number.parseFloat(token("duration", "duration-fast")),
  slow: Number.parseFloat(token("duration", "duration-slow")),
  easing: token("easing", "ease-standard").replace(/\s+/g, ""),
  reducedMax: 0.01,
};

/** What moves: these properties may animate; colour transitions are allowed on state changes. */
const COMPOSITOR = new Set(["transform", "opacity", "translate", "scale", "rotate"]);
const COLOUR = /(^|-)color$|^background-color$|^fill$|^stroke$/;
const FORBIDDEN = new Set([
  "width",
  "height",
  "top",
  "left",
  "right",
  "bottom",
  "margin",
  "padding",
  "filter",
  "backdrop-filter",
  "-webkit-backdrop-filter",
]);

export type RunningAnimation = {
  target: string;
  kind: string;
  property: string;
  duration: number;
  /** An endless animation (a loop such as the BrandStrip's) has no duration token to match. */
  endless: boolean;
  easing: string;
};

/** Splits a computed list value at its top-level commas (`ease, cubic-bezier(0.2, 0, 0, 1)`). */
export function splitList(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "(") depth++;
    else if (value[i] === ")") depth--;
    else if (value[i] === "," && depth === 0) {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(value.slice(start).trim());
  return parts.filter(Boolean);
}

/**
 * The easing an animation actually runs with. A transition's effect carries its timing function;
 * a CSS keyframe animation's effect reports `linear`, and its timing function is the computed
 * `animation-timing-function` at the position of its name in `animation-name` (lists repeat).
 */
export function animationEasing(raw: {
  kind: "transition" | "animation" | "script";
  effectEasing: string;
  animationName?: string;
  names?: string;
  functions?: string;
}): string {
  const clean = (value: string) => value.replace(/\s+/g, "");
  if (raw.kind !== "animation" || !raw.names || !raw.functions) return clean(raw.effectEasing);
  const names = splitList(raw.names);
  const functions = splitList(raw.functions);
  const index = Math.max(0, names.indexOf(raw.animationName ?? ""));
  return clean(functions[index % functions.length] ?? raw.effectEasing);
}

/** Remembers the animations running now, so `runningAnimations(…, { since })` leaves them out. */
export async function markAnimations(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __designSeen: WeakSet<Animation> }).__designSeen = new WeakSet(
      document.getAnimations(),
    );
  });
}

type RawAnimation = {
  target: string;
  kind: "transition" | "animation" | "script";
  animationName?: string;
  property: string;
  duration: number;
  endless: boolean;
  effectEasing: string;
  names?: string;
  functions?: string;
};

/**
 * The running animations and transitions on the page, or inside `root`, or of the elements
 * matching `targets` themselves. With `since`, only those started after the last
 * `markAnimations` (the ones the action started; a Skeleton's endless pulse is left out).
 */
export async function runningAnimations(
  page: Page,
  root?: string,
  targets?: string,
  options: { since?: boolean } = {},
): Promise<RunningAnimation[]> {
  const raw: RawAnimation[] = await page.evaluate(
    ({ rootSelector, targetSelector, since }) => {
      const scope = rootSelector ? document.querySelector(rootSelector) : null;
      const seen = (window as unknown as { __designSeen?: WeakSet<Animation> }).__designSeen;
      const describe = (element: Element | null) => {
        if (!element) return "?";
        const label =
          element.getAttribute("aria-label") ||
          element.getAttribute("data-slot") ||
          (element.textContent ?? "").trim().slice(0, 30);
        return `${element.tagName.toLowerCase()}${label ? ` "${label}"` : ""}`;
      };
      return document.getAnimations().flatMap((animation) => {
        if (since && seen?.has(animation)) return [];
        const effect = animation.effect as KeyframeEffect | null;
        const target = effect?.target ?? null;
        if (scope && target && !scope.contains(target)) return [];
        if (targetSelector && !(target instanceof Element && target.matches(targetSelector)))
          return [];
        const timing = effect?.getTiming() ?? {};
        const css = animation as Animation & {
          transitionProperty?: string;
          animationName?: string;
        };
        const kind = css.transitionProperty
          ? "transition"
          : css.animationName
            ? "animation"
            : "script";
        const style = target instanceof Element ? getComputedStyle(target) : null;
        const properties = css.transitionProperty
          ? [css.transitionProperty]
          : [
              ...new Set(
                (effect?.getKeyframes() ?? []).flatMap((frame) =>
                  Object.keys(frame).filter(
                    (key) => !["offset", "easing", "composite", "computedOffset"].includes(key),
                  ),
                ),
              ),
            ].map((key) => key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`));
        return properties.map((property) => ({
          target: describe(target),
          kind,
          animationName: css.animationName,
          property,
          duration: Number(timing.duration ?? 0),
          endless: timing.iterations === Infinity,
          effectEasing: String(timing.easing ?? "linear"),
          names: style?.animationName,
          functions: style?.animationTimingFunction,
        }));
      });
    },
    { rootSelector: root ?? null, targetSelector: targets ?? null, since: options.since ?? false },
  );
  return raw.map((animation) => ({
    target: animation.target,
    kind:
      animation.kind === "animation"
        ? `animation ${animation.animationName ?? ""}`.trim()
        : animation.kind,
    property: animation.property,
    duration: animation.duration,
    endless: animation.endless,
    easing: animationEasing(animation),
  }));
}

/**
 * Departures from the tokens: `expected` is the duration the interaction's tokens give (fast for
 * hover, press and focus; slow for sheets, dialogs and drawers).
 */
export function motionFailures(animations: RunningAnimation[], expected: number): string[] {
  const failures: string[] = [];
  for (const animation of animations) {
    const name = `${animation.target} ${animation.kind} ${animation.property}`;
    if (animation.property === "all")
      failures.push(`${name}: transitions name their properties, never all`);
    if (animation.endless) {
      failures.push(
        `${name}: an endless animation started by the action (name it in the manifest)`,
      );
      continue;
    }
    if (animation.duration !== expected)
      failures.push(`${name}: duration ${animation.duration} ms → ${expected} ms`);
    if (animation.easing !== MOTION.easing)
      failures.push(`${name}: easing ${animation.easing} → ${MOTION.easing}`);
    failures.push(...propertyFailures([animation]));
  }
  return failures;
}

/** Animations that move anything but transform, opacity and colour (spec 11, section 5.7). */
export function propertyFailures(animations: RunningAnimation[]): string[] {
  return animations.flatMap((animation) => {
    const property = animation.property;
    const ok =
      COMPOSITOR.has(property) ||
      COLOUR.test(property) ||
      property === "box-shadow" ||
      property.startsWith("--");
    const forbidden = FORBIDDEN.has(property) || /^(margin|padding)-/.test(property);
    return ok && !forbidden
      ? []
      : [`${animation.target} animates ${property}: only transform, opacity and colours may move`];
  });
}

/** Under reduced motion nothing runs longer than 0.01 ms. */
export function reducedMotionFailures(animations: RunningAnimation[]): string[] {
  return animations
    .filter((animation) => animation.duration > MOTION.reducedMax)
    .map(
      (animation) =>
        `${animation.target} ${animation.kind} ${animation.property}: ${animation.duration} ms under reduced motion`,
    );
}

/** Elements in `root` that declare `transition-property: all` with a duration. */
export async function transitionAllFailures(page: Page, root: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const scope = document.querySelector(selector);
    if (!scope) return [`${selector} is not on the page`];
    return [scope, ...scope.querySelectorAll("*")].flatMap((element) => {
      const style = getComputedStyle(element);
      const properties = style.transitionProperty.split(",").map((item) => item.trim());
      const durations = style.transitionDuration.split(",").map((item) => Number.parseFloat(item));
      const all = properties.some(
        (property, i) => property === "all" && (durations[i % durations.length] ?? 0) > 0,
      );
      if (!all) return [];
      const label = (element.textContent ?? "").trim().slice(0, 30);
      return [
        `${element.tagName.toLowerCase()}${label ? ` "${label}"` : ""}: transition-property all`,
      ];
    });
  }, root);
}
