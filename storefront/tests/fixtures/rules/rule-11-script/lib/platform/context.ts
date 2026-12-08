const key = "process";

// A computed key that is not Symbol.for("..."), so it could name process.
export const env = (globalThis as unknown as Record<string, { env: unknown }>)[key]!.env;
