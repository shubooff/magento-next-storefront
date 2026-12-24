import type { Instrumentation } from "next";

import { validateEnv } from "@/lib/config/env";
import { reportRequestError, startAlerts } from "@/lib/platform/alerts";

/** Once per server instance, before its first request; never during `next build`. */
export function register() {
  validateEnv("runtime");
  startAlerts();
}

/** An error nobody caught. Its request (address, headers) and its message are not passed on. */
export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  reportRequestError(error, context.routeType);
};
