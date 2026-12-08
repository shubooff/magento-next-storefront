// Computed CSS colours → OKLab with alpha (spec 11, sections 3.2 and 6).
//
// The canvas boards compute `oklch(…)` (their tokens are written that way) and the build computes
// whatever Lightning CSS turned the same tokens into (`lab(…)`, `oklab(…)` for color-mix, `rgb(…)`),
// so colours are compared in one space at full precision, never as rounded hex. The matrices are
// CSS Color 4's (sample code in its section 18).

const D50 = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];
const KAPPA = 24389 / 27;
const EPSILON = 216 / 24389;

const D50_TO_D65 = [
  [0.955473421488075, -0.02309845494876471, 0.06325924320057072],
  [-0.0283697093338637, 1.0099953980813041, 0.021041441191917323],
  [0.012314014864481998, -0.020507649298898964, 1.330365926242124],
];
const LINEAR_SRGB_TO_XYZ = [
  [506752 / 1228815, 87881 / 245763, 12673 / 70218],
  [87098 / 409605, 175762 / 245763, 12673 / 175545],
  [7918 / 409605, 87881 / 737289, 1001167 / 1053270],
];
const LINEAR_P3_TO_XYZ = [
  [608311 / 1250200, 189793 / 714400, 198249 / 1000160],
  [35783 / 156275, 247089 / 357200, 198249 / 2500400],
  [0, 32229 / 714400, 5220557 / 5000800],
];
const XYZ_TO_LMS = [
  [0.819022437996703, 0.3619062600528904, -0.1288737815209879],
  [0.0329836539323885, 0.9292868615863434, 0.0361446663506424],
  [0.0481771893596242, 0.2642395317527308, 0.6335478284694309],
];
const LMS_TO_OKLAB = [
  [0.210454268309314, 0.7936177747023054, -0.0040720430116193],
  [1.9779985324311684, -2.4285922420485799, 0.450593709617411],
  [0.0259040424655478, 0.7827717124575296, -0.8086757549230384],
];

function multiply(matrix, [x, y, z]) {
  return matrix.map(([a, b, c]) => a * x + b * y + c * z);
}

function decodeGamma(channel) {
  const abs = Math.abs(channel);
  const linear = abs <= 0.04045 ? abs / 12.92 : ((abs + 0.055) / 1.055) ** 2.4;
  return Math.sign(channel) * linear;
}

function xyzD65ToOklab(xyz) {
  const lms = multiply(XYZ_TO_LMS, xyz).map(Math.cbrt);
  return multiply(LMS_TO_OKLAB, lms);
}

function labToXyzD50([l, a, b]) {
  const f1 = (l + 16) / 116;
  const f0 = a / 500 + f1;
  const f2 = f1 - b / 200;
  const x = f0 ** 3 > EPSILON ? f0 ** 3 : (116 * f0 - 16) / KAPPA;
  const y = l > KAPPA * EPSILON ? ((l + 16) / 116) ** 3 : l / KAPPA;
  const z = f2 ** 3 > EPSILON ? f2 ** 3 : (116 * f2 - 16) / KAPPA;
  return [x * D50[0], y * D50[1], z * D50[2]];
}

function polar(l, c, h) {
  const radians = (h * Math.PI) / 180;
  return [l, c * Math.cos(radians), c * Math.sin(radians)];
}

/** A number, a percentage of `percentOf`, or `none` (0). */
function component(token, percentOf = 1) {
  if (token === "none") return 0;
  if (token.endsWith("%")) return (Number(token.slice(0, -1)) / 100) * percentOf;
  if (token.endsWith("deg")) return Number(token.slice(0, -3));
  const value = Number(token);
  if (!Number.isFinite(value)) throw new Error(`not a colour component: ${token}`);
  return value;
}

function splitArguments(body) {
  const [channels, alpha] = body.split("/").map((part) => part.trim());
  const parts = channels.includes(",")
    ? channels.split(",").map((part) => part.trim())
    : channels.split(/\s+/);
  return { parts, alpha: alpha === undefined ? null : alpha };
}

const round = (value) => Number(value.toPrecision(12));

/**
 * A computed colour as `[L, a, b, alpha]` in OKLab. Throws on a form it does not know, so a new
 * serialisation fails the run instead of comparing wrongly.
 */
export function toOklab(input) {
  const text = input.trim().toLowerCase();
  if (text === "transparent") return [0, 0, 0, 0];
  const match = /^([a-z-]+)\((.*)\)$/.exec(text);
  if (!match) throw new Error(`not a colour: ${input}`);
  const [, fn, body] = match;
  let { parts, alpha } = splitArguments(body);
  let lab;
  switch (fn) {
    case "rgb":
    case "rgba": {
      if (parts.length === 4) alpha = parts.pop();
      const linear = parts.map((part) => decodeGamma(component(part, 255) / 255));
      lab = xyzD65ToOklab(multiply(LINEAR_SRGB_TO_XYZ, linear));
      break;
    }
    case "oklab":
      lab = [component(parts[0]), component(parts[1], 0.4), component(parts[2], 0.4)];
      break;
    case "oklch":
      lab = polar(component(parts[0]), component(parts[1], 0.4), component(parts[2]));
      break;
    case "lab": {
      const cie = [component(parts[0], 100), component(parts[1], 125), component(parts[2], 125)];
      lab = xyzD65ToOklab(multiply(D50_TO_D65, labToXyzD50(cie)));
      break;
    }
    case "lch": {
      const cie = polar(component(parts[0], 100), component(parts[1], 150), component(parts[2]));
      lab = xyzD65ToOklab(multiply(D50_TO_D65, labToXyzD50(cie)));
      break;
    }
    case "color": {
      const [space, ...channels] = parts;
      const values = channels.map((part) => component(part));
      if (space === "srgb") {
        lab = xyzD65ToOklab(multiply(LINEAR_SRGB_TO_XYZ, values.map(decodeGamma)));
      } else if (space === "srgb-linear") {
        lab = xyzD65ToOklab(multiply(LINEAR_SRGB_TO_XYZ, values));
      } else if (space === "display-p3") {
        lab = xyzD65ToOklab(multiply(LINEAR_P3_TO_XYZ, values.map(decodeGamma)));
      } else if (space === "xyz" || space === "xyz-d65") {
        lab = xyzD65ToOklab(values);
      } else if (space === "xyz-d50") {
        lab = xyzD65ToOklab(multiply(D50_TO_D65, values));
      } else throw new Error(`colour space not handled: ${input}`);
      break;
    }
    default:
      throw new Error(`colour function not handled: ${input}`);
  }
  const a = alpha === null ? 1 : component(alpha);
  return [...lab.map(round), round(a)];
}

/**
 * The distance between two OKLab colours with alpha: the OKLab distance of the colours, or the
 * alpha difference when that is larger (a fully transparent colour has no hue to compare).
 */
export function colourDistance(one, two) {
  const alpha = Math.abs(one[3] - two[3]);
  if (one[3] === 0 && two[3] === 0) return 0;
  const colour = Math.hypot(one[0] - two[0], one[1] - two[1], one[2] - two[2]);
  return Math.max(colour, alpha);
}

/** `oklab(L a b / alpha)` with four decimals, for messages. */
export function formatOklab([l, a, b, alpha]) {
  const fixed = (value) => value.toFixed(4);
  return `oklab(${fixed(l)} ${fixed(a)} ${fixed(b)}${alpha === 1 ? "" : ` / ${fixed(alpha)}`})`;
}
