/**
 * Which parts of a breadcrumb give way on a narrow line (#791, D-254): the first ones after "Home",
 * each as a whole, to one "…", once the current page would keep less than about eight letters. The
 * server cannot measure text, so the widths are estimated, rather too wide than too narrow, and each
 * part gets a container query at which it leaves. Pure CSS: nothing moves after the first paint.
 */

/** 13 px letters of the interface's face, in px: measured on Archivo, rounded up. */
const WIDE = 12;
const CAPITAL = 9;
const LETTER = 7.3;
const NARROW = 4.5;
/** Other scripts: about the em square for the ideographic ones, else a wide letter. */
const IDEOGRAPH = 13;
const OTHER_SCRIPT = 9;

/** A part's chevron with the gaps around it. */
const SEPARATOR = 22;
const ELLIPSIS = 13;
/** What the current page keeps before a part gives way: about eight letters. */
const KEPT = 56; // `min-w-14`

function letterWidth(letter: string): number {
  if (/[MWmw@%]/.test(letter)) return WIDE;
  if (/[ijltfrI.,:;'’ ()|-]/.test(letter)) return NARROW;
  if (/[A-ZÀ-ÖØ-Þ]/.test(letter)) return CAPITAL;
  const code = letter.codePointAt(0) ?? 0;
  if (code >= 0x2e80) return IDEOGRAPH;
  return code > 0x24f ? OTHER_SCRIPT : LETTER;
}

/** The estimated width of a part's text, in px. */
export function textWidth(text: string): number {
  return [...text].reduce((sum, letter) => sum + letterWidth(letter), 0);
}

// Written out, because Tailwind reads class names from the source. [below, hides, shows]
const STEPS = [
  [240, "@max-[240px]:hidden", "@max-[240px]:inline-flex"],
  [256, "@max-[256px]:hidden", "@max-[256px]:inline-flex"],
  [272, "@max-[272px]:hidden", "@max-[272px]:inline-flex"],
  [288, "@max-[288px]:hidden", "@max-[288px]:inline-flex"],
  [304, "@max-[304px]:hidden", "@max-[304px]:inline-flex"],
  [320, "@max-[320px]:hidden", "@max-[320px]:inline-flex"],
  [336, "@max-[336px]:hidden", "@max-[336px]:inline-flex"],
  [352, "@max-[352px]:hidden", "@max-[352px]:inline-flex"],
  [368, "@max-[368px]:hidden", "@max-[368px]:inline-flex"],
  [384, "@max-[384px]:hidden", "@max-[384px]:inline-flex"],
  [416, "@max-[416px]:hidden", "@max-[416px]:inline-flex"],
  [448, "@max-[448px]:hidden", "@max-[448px]:inline-flex"],
  [480, "@max-[480px]:hidden", "@max-[480px]:inline-flex"],
  [544, "@max-[544px]:hidden", "@max-[544px]:inline-flex"],
  [608, "@max-[608px]:hidden", "@max-[608px]:inline-flex"],
  [704, "@max-[704px]:hidden", "@max-[704px]:inline-flex"],
  [832, "@max-[832px]:hidden", "@max-[832px]:inline-flex"],
  [1024, "@max-[1024px]:hidden", "@max-[1024px]:inline-flex"],
  [1216, "@max-[1216px]:hidden", "@max-[1216px]:inline-flex"],
  [1440, "@max-[1440px]:hidden", "@max-[1440px]:inline-flex"],
] as const;

const stepFor = (width: number) => STEPS.find(([below]) => below >= width) ?? STEPS.at(-1)!;

/**
 * The classes of a trail's ancestors, in their order, and of the "…" that stands for those that
 * left; and of the page's own part, which keeps its floor whatever the estimates miss: from there on
 * the ancestors are cut. `current` is the page's name; undefined while it is read.
 */
export function fitTrail(
  home: string,
  ancestors: readonly string[],
  current: string | undefined,
): {
  readonly ancestors: readonly string[];
  readonly more: string | null;
  readonly current: string;
} {
  const kept = current === undefined ? KEPT : Math.min(KEPT, textWidth(current));
  const start = textWidth(home) + SEPARATOR + kept;
  // The line's width with the ancestors from `index` on.
  const needed = ancestors.map(
    (_, index) =>
      start +
      (index > 0 ? ELLIPSIS + SEPARATOR : 0) +
      ancestors.slice(index).reduce((sum, name) => sum + textWidth(name) + SEPARATOR, 0),
  );
  // No part leaves before the one in front of it: one narrower than the "…" would ask for that, and
  // a level would be missing with no "…" to say so.
  const steps = needed.map((_, index) => stepFor(Math.min(...needed.slice(0, index + 1))));
  return {
    ancestors: steps.map((step) => step[1]),
    more: steps[0]?.[2] ?? null,
    current: kept < KEPT ? "shrink-0" : "min-w-14 shrink-[9999]",
  };
}
