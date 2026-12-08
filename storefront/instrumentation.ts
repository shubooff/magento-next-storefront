import { validateEnv } from "@/lib/config/env";

export function register() {
  validateEnv("runtime");
}
