const { env } = globalThis.process;

export const routeMapUrl = env.ROUTE_MAP_URL;

const proc = process;
export const secret = proc.env.SECRET;

const { ...rest } = process;
export const token = rest.env.TOKEN;

let assigned;
({ env: assigned } = process);
export const late = assigned;

export { env as forwarded } from "node:process";
export const dynamic = async () => (await import("node:process")).env.SECRET;

const { process: viaGlobal } = globalThis;
export const fromGlobal = viaGlobal.env.SECRET;

const g = globalThis;
export const fromAlias = g.process.env.TOKEN;

const { env: castEnv } = process as unknown as { env: Record<string, string> };
export const fromCast = castEnv.SECRET;

const bang = process!;
export const fromBang = bang.env.TOKEN;

export default globalThis;

const required = require("node:process");
export const fromRequire = required.env.X;

export const viaWindow = () => window.process.env.SECRET;
export const viaSelf = () => self.process.env.SECRET;
export const viaNested = () => globalThis.globalThis.process.env.SECRET;
export const viaAngle = () => (<any>process).env.SECRET;
export const viaAngleGlobal = () => (<any>globalThis).process.env.SECRET;

const viaTemplate = require(`node:process`);
export const fromTemplate = viaTemplate.env.X;

const selfProcess = self.process;
export const fromSelf = selfProcess.env.SECRET;
const { env: windowEnv } = window.process;
export const fromWindow = windowEnv.SECRET;
