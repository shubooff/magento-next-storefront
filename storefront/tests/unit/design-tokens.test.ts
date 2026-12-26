import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// Guards the token values (spec 07, sections 3, 3.1 and 7): the approved North Loom values (D-084)
// for both schemes, every colour token reaches Tailwind, the text pairs keep WCAG 2.2 AA contrast in
// both schemes, and the signal colour stays apart from the error colour.

const css = readFileSync(new URL("../../app/styles/tokens.css", import.meta.url), "utf8");

type Oklch = { l: number; c: number; h: number; alpha: number };

function parseOklch(text: string): Oklch {
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(
    text.trim(),
  );
  if (!match) throw new Error(`not an oklch() value: ${text}`);
  return {
    l: Number(match[1]),
    c: Number(match[2]),
    h: Number(match[3]),
    alpha: Number(match[4] ?? 1),
  };
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim());
}

function colourTokens(): Map<string, { light: Oklch; dark: Oklch }> {
  const block = /:root,\s*\[data-theme\][^{]*\{([^}]*)\}/.exec(css);
  if (!block) throw new Error("the colour token block (:root, [data-theme]) is missing");
  const tokens = new Map<string, { light: Oklch; dark: Oklch }>();
  for (const [, name, value] of block[1]!.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    const pair = /^light-dark\(([\s\S]*)\)$/.exec(value!.trim());
    if (!pair) throw new Error(`--${name} is not written as light-dark(<light>, <dark>)`);
    const [light, dark, ...rest] = splitTopLevel(pair[1]!);
    if (!light || !dark || rest.length > 0) throw new Error(`--${name} needs exactly two values`);
    tokens.set(name!, { light: parseOklch(light), dark: parseOklch(dark) });
  }
  return tokens;
}

// OKLCH → linear sRGB (Björn Ottosson's matrices), clipped to the sRGB gamut.
function linearSrgb({ l, c, h }: Oklch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (x: number) => Math.min(1, Math.max(0, x));
  return [
    clip(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
    clip(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
    clip(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
  ];
}

function luminance(colour: Oklch): number {
  const [r, g, b] = linearSrgb(colour);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Oklch, b: Oklch): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `color-mix(in oklab, fg <share>, bg)`, as Tailwind writes bg-success/10 over a surface. */
function mix(fg: Oklch, share: number, bg: Oklch): Oklch {
  const lab = ({ l, c, h }: Oklch) => [
    l,
    c * Math.cos((h * Math.PI) / 180),
    c * Math.sin((h * Math.PI) / 180),
  ];
  const [l1, a1, b1] = lab(fg) as [number, number, number];
  const [l2, a2, b2] = lab(bg) as [number, number, number];
  const [l, a, b] = [
    l1 * share + l2 * (1 - share),
    a1 * share + a2 * (1 - share),
    b1 * share + b2 * (1 - share),
  ];
  return { l, c: Math.hypot(a, b), h: (Math.atan2(b, a) * 180) / Math.PI, alpha: 1 };
}

const tokens = colourTokens();

function token(name: string, scheme: "light" | "dark"): Oklch {
  const pair = tokens.get(name);
  if (!pair) throw new Error(`--${name} is missing`);
  return pair[scheme];
}

// The names generated shadcn components read, and this project's additions.
const NAMES = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "success",
  "warning",
  "border",
  "input",
  "swatch-ring",
  "ring",
  "overlay",
];

// Spec 07 section 3.1, the values the owner approved with the DS-1 artifact (D-084): [light, dark].
const APPROVED: Record<string, [string, string]> = {
  background: ["oklch(0.985 0.002 255)", "oklch(0.165 0.008 255)"],
  foreground: ["oklch(0.2 0.012 255)", "oklch(0.955 0.004 255)"],
  card: ["oklch(1 0 0)", "oklch(0.205 0.009 255)"],
  "card-foreground": ["oklch(0.2 0.012 255)", "oklch(0.955 0.004 255)"],
  popover: ["oklch(1 0 0)", "oklch(0.205 0.009 255)"],
  "popover-foreground": ["oklch(0.2 0.012 255)", "oklch(0.955 0.004 255)"],
  primary: ["oklch(0.57 0.19 33)", "oklch(0.71 0.17 36)"],
  "primary-foreground": ["oklch(0.99 0.004 35)", "oklch(0.17 0.03 35)"],
  secondary: ["oklch(0.955 0.004 255)", "oklch(0.255 0.01 255)"],
  "secondary-foreground": ["oklch(0.2 0.012 255)", "oklch(0.955 0.004 255)"],
  muted: ["oklch(0.955 0.004 255)", "oklch(0.255 0.01 255)"],
  "muted-foreground": ["oklch(0.47 0.014 255)", "oklch(0.74 0.012 255)"],
  accent: ["oklch(0.945 0.005 255)", "oklch(0.275 0.011 255)"],
  "accent-foreground": ["oklch(0.2 0.012 255)", "oklch(0.955 0.004 255)"],
  destructive: ["oklch(0.48 0.175 8)", "oklch(0.78 0.12 0)"],
  success: ["oklch(0.5 0.1 165)", "oklch(0.78 0.12 165)"],
  warning: ["oklch(0.51 0.105 78)", "oklch(0.82 0.13 82)"],
  border: ["oklch(0.9 0.005 255)", "oklch(0.29 0.01 255)"],
  input: ["oklch(0.6 0.012 255)", "oklch(0.55 0.012 255)"],
  "swatch-ring": ["oklch(0.6 0.012 255)", "oklch(0.74 0.012 255)"],
  ring: ["oklch(0.2 0.012 255)", "oklch(0.955 0.004 255)"],
  overlay: ["oklch(0.2 0.012 255 / 0.45)", "oklch(0 0 0 / 0.6)"],
};

const SURFACES = ["background", "card", "popover", "secondary", "muted", "accent"];

// [foreground, background, minimum]: 4.5 for text (1.4.3), 3 for control outlines and focus (1.4.11).
const PAIRS: Array<[string, string, number]> = [
  ...SURFACES.map((surface): [string, string, number] => ["foreground", surface, 4.5]),
  ...SURFACES.map((surface): [string, string, number] => ["muted-foreground", surface, 4.5]),
  ["card-foreground", "card", 4.5],
  ["popover-foreground", "popover", 4.5],
  ["secondary-foreground", "secondary", 4.5],
  ["accent-foreground", "accent", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["primary", "background", 4.5],
  ["primary", "card", 4.5],
  ["destructive", "background", 4.5],
  ["destructive", "card", 4.5],
  ["success", "background", 4.5],
  ["success", "card", 4.5],
  ["warning", "background", 4.5],
  ["warning", "card", 4.5],
  ["background", "foreground", 4.5],
  ["input", "background", 3],
  ["input", "card", 3],
  ["swatch-ring", "background", 3],
  ["swatch-ring", "card", 3],
  ["ring", "background", 3],
  ["ring", "card", 3],
];

describe("design tokens", () => {
  it("defines every colour name the components read, and nothing else", () => {
    expect([...tokens.keys()].sort()).toEqual([...NAMES].sort());
  });

  it.each(Object.entries(APPROVED))("--%s has the approved light and dark values", (name, pair) => {
    const [light, dark] = pair.map(parseOklch);
    expect(tokens.get(name)).toEqual({ light, dark });
  });

  it("draws focus in ink: --ring is --foreground in both schemes", () => {
    expect(tokens.get("ring")).toEqual(tokens.get("foreground"));
  });

  it("exposes every colour token to Tailwind under the same name", () => {
    for (const name of tokens.keys()) {
      expect(css, `--color-${name}`).toContain(`--color-${name}: var(--${name});`);
    }
  });

  for (const scheme of ["light", "dark"] as const) {
    it.each(PAIRS)(`${scheme}: --%s on --%s reaches %s:1`, (fg, bg, minimum) => {
      expect(contrast(token(fg, scheme), token(bg, scheme))).toBeGreaterThanOrEqual(minimum);
    });

    // 10 % is the tint at rest (status badges, destructive buttons); 15 % is a destructive button's
    // hover. A linked success or warning badge underlines on hover instead: their 15 % tints fall
    // short of 4.5:1 in light.
    it.each([
      ["success", [0.1]],
      ["warning", [0.1]],
      ["destructive", [0.1, 0.15]],
    ] as const)(`${scheme}: %s text on its tints %j reaches 4.5:1`, (tone, shares) => {
      for (const surface of ["background", "card"]) {
        for (const share of shares) {
          const tint = mix(token(tone, scheme), share, token(surface, scheme));
          expect(contrast(token(tone, scheme), tint)).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    // Errors never borrow the signal colour (D-084): the two differ in colour (OKLab distance)
    // and in lightness, so they are told apart without relying on hue alone.
    it(`${scheme}: --primary and --destructive stay apart`, () => {
      const lab = ({ l, c, h }: Oklch) => [
        l,
        c * Math.cos((h * Math.PI) / 180),
        c * Math.sin((h * Math.PI) / 180),
      ];
      const [p, d] = [lab(token("primary", scheme)), lab(token("destructive", scheme))];
      expect(Math.hypot(p[0]! - d[0]!, p[1]! - d[1]!, p[2]! - d[2]!)).toBeGreaterThanOrEqual(0.1);
      expect(
        contrast(token("primary", scheme), token("destructive", scheme)),
      ).toBeGreaterThanOrEqual(1.25);
    });

    // Selection is ink (D-084): a checked control's mark (--background) on its --foreground fill.
    it(`${scheme}: a selected control's mark on its ink fill reaches 4.5:1`, () => {
      expect(
        contrast(token("background", scheme), token("foreground", scheme)),
      ).toBeGreaterThanOrEqual(4.5);
    });
  }
});
