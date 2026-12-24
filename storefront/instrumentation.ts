import type { Instrumentation } from "next";

import { validateEnv } from "@/lib/config/env";
import { reportRequestError, startAlerts } from "@/lib/platform/alerts";
import { logEvent } from "@/lib/platform/log";

/** Once per server instance, before its first request; never during `next build`. */
export function register() {
  // First: a wrong setting fails every request, which is when an alert is needed most.
  startAlerts();
  try {
    validateEnv("runtime");
  } catch (error) {
    // Next.js prints the error, which names the variables; its hook below does not hear of it.
    logEvent("error", "server.not_started", { reason: "environment" });
    throw error;
  }
}

/** An error nobody caught. Its request (address, headers) and its message are not passed on. */
export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  reportRequestError(error, context.routeType);
};
