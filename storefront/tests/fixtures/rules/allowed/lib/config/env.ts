import type { Process } from "node:process";

const targetEnv = process.env.VERCEL_TARGET_ENV;

export const env = { isProduction: targetEnv === "production" } as const;

export type RuntimeProcess = Process;
