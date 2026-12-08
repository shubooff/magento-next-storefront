let routeMap: Map<string, string> | null = null;

export function routes() {
  routeMap ??= new Map();
  return routeMap;
}

export const workingDirectory = () => process.cwd();

export const isNode = typeof process !== "undefined";

export function describe(process: string) {
  return process;
}

export const pid = () => (process as NodeJS.Process).pid;

export function readConfig(process: { env: string }) {
  return process.env;
}
