import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import { waitUntil } from "@vercel/functions";

import { env } from "@/lib/config/env";

import { logEvent, onEvent } from "./log";
import type { EventLine, EventListener } from "./log";

// Alerts (spec 10, section 5; P7-5, D-228): the logged events that need a person are sent to Sentry,
// which groups them and writes the e-mails. One HTTPS request to its envelope endpoint, no SDK: the
// request holds what is written here and nothing else.
//
// No personal data: ALERTS names the events and, for each field, the values that may leave. Anything
// else in an event stays in the shop's own log.

/** The same alert (its kind and title) leaves an instance once in this time. */
const SAME_ALERT_MS = 60 * 60_000;
/** After an alert that did not arrive, the same one may try again this soon. */
const AFTER_FAILURE_MS = 60_000;
/** Of one group, per instance and hour: a flood of one never keeps back another. */
const MOST_PER_HOUR = 10;
const SEND_TIMEOUT_MS = 3_000;
const DEFAULT_PAUSE_S = 60;
const LONGEST_PAUSE_S = 24 * 60 * 60;

/** The value to send, or null for one that is not of the kind expected, which stays here. */
type Allowed = (value: unknown) => string | null;

const oneOf =
  (...values: readonly string[]): Allowed =>
  (value) =>
    typeof value === "string" && values.includes(value) ? value : null;
/** A name from our code: an operation, an error's class. */
const codeName: Allowed = (value) =>
  typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(value) ? value : null;
const httpStatus: Allowed = (value) =>
  typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599
    ? String(value)
    : null;

type Alert = {
  /** The lowest level that is sent. */
  readonly from: "warn" | "error";
  readonly fields: Readonly<Record<string, Allowed>>;
  /** The fields that make a kind: one group in Sentry, so one e-mail a day. */
  readonly kind: readonly string[];
  /** The alert's title, for the shop's owner. */
  readonly title: (sent: Readonly<Record<string, string>>) => string;
};

const PLACEMENT_TITLES: Readonly<Record<string, string>> = {
  charged: "A card was charged and Magento saved no order",
  unknown: "Magento did not say whether an order was placed",
  failed: "An order whose outcome was unknown was not placed",
  unrecorded: "An order's outcome could not be recorded: Redis did not answer",
  unavailable: "Orders are refused: Redis does not answer",
};

const ALERTS: Readonly<Record<string, Alert>> = {
  "magento.error": {
    from: "error",
    fields: {
      type: codeName,
      operation: codeName,
      status: httpStatus,
      method: oneOf("GET", "POST"),
    },
    kind: ["type"],
    title: ({ type, operation = "a call" }) =>
      type === "MagentoUnavailable" ? "Magento does not answer" : `Magento failed (${operation})`,
  },
  // A refusal is a warning in the log, and here an alert: with a wrong secret every delivery is
  // refused, and the shop goes on showing old prices.
  "webhook.refused": {
    from: "warn",
    fields: {
      reason: oneOf(
        "signature invalid",
        "signature stale",
        "invalid delivery ID",
        "malformed payload",
      ),
    },
    kind: ["reason"],
    title: ({ reason = "other" }) => `A cache update from Magento was refused: ${reason}`,
  },
  "revalidation.rejected": {
    from: "error",
    fields: {
      endpoint: oneOf("webhook", "manual"),
      reason: oneOf("Redis unavailable", "purge API unavailable", "invalidation rejected"),
    },
    kind: ["reason"],
    title: ({ reason = "other" }) => `A cache update could not be carried out: ${reason}`,
  },
  "order.placement": {
    from: "error",
    fields: { state: oneOf(...Object.keys(PLACEMENT_TITLES)) },
    kind: ["state"],
    title: ({ state = "" }) => PLACEMENT_TITLES[state] ?? "An order could not be placed",
  },
  "server.not_started": {
    from: "error",
    fields: { reason: oneOf("environment") },
    kind: ["reason"],
    title: () => "The shop cannot start: a setting is missing or wrong",
  },
  "request.failed": {
    from: "error",
    fields: {
      type: codeName,
      source: oneOf("render", "route", "action", "proxy"),
      // What Next.js calls the error in the server's log.
      digest: (value) =>
        typeof value === "string" && /^\d{1,20}(?:@E\d{1,6})?$/.test(value) ? value : null,
    },
    kind: ["type", "source"],
    title: ({ type = "Error", source = "request" }) => `The shop failed: ${type} (${source})`,
  },
};

type Destination = { readonly url: string; readonly key: string };

/** `https://<key>@<host>/<project>`, as Sentry shows it; null when it is not one. */
export function parseDsn(dsn: string): Destination | null {
  const parts = /^https:\/\/([0-9a-zA-Z]{1,64})@([a-z0-9.-]+(?::\d+)?)\/(\d+)$/.exec(dsn);
  if (!parts) return null;
  const [, key, host, project] = parts;
  return { url: `https://${host}/api/${project}/envelope/`, key: key! };
}

/** The alert as it leaves, or null for an event nobody is told of. */
export function alertOf(
  level: "info" | "warn" | "error",
  line: EventLine,
): { readonly name: string; readonly title: string; readonly tags: Record<string, string> } | null {
  const name = String(line.event);
  const alert = Object.hasOwn(ALERTS, name) ? ALERTS[name]! : null;
  if (!alert || level === "info" || (level === "warn" && alert.from === "error")) return null;
  const tags: Record<string, string> = {};
  for (const [field, allowed] of Object.entries(alert.fields)) {
    const value = allowed(line[field]);
    if (value !== null) tags[field] = value;
  }
  return { name, title: alert.title(tags), tags };
}

/** How long Sentry asks to be left alone, in seconds (its rate-limiting rules for SDKs); 0 for not. */
function pauseAsked(response: Response): number {
  const limits = response.headers.get("x-sentry-rate-limits");
  if (limits) {
    // "<seconds>:<categories, ;-separated, none for all>:<scope>…", comma-separated.
    const ours = limits.split(",").map((limit) => {
      const [seconds = "", categories = ""] = limit.trim().split(":");
      return categories === "" || categories.split(";").includes("error") ? Number(seconds) : 0;
    });
    return Math.max(0, ...ours.filter(Number.isFinite));
  }
  if (response.status !== 429) return 0;
  return Number(response.headers.get("retry-after")) || DEFAULT_PAUSE_S;
}

/** Sends the alerts of this instance, never more than the limits above. */
export function alertListener(destination: Destination, environment: string): EventListener {
  // When the same alert may be sent again, and how often it happened meanwhile.
  const recent = new Map<string, { until: number; more: number }>();
  const sent = new Map<string, number[]>();
  let pausedUntil = 0;

  async function send(alert: NonNullable<ReturnType<typeof alertOf>>): Promise<void> {
    const now = Date.now();
    const group = ALERTS[alert.name]!.kind.map((field) => alert.tags[field] ?? "");
    // The environment too: staging must not mute production.
    const fingerprint = [environment, alert.name, ...group];
    const cause = JSON.stringify(fingerprint);
    const key = `${cause} ${alert.title}`;
    const last = recent.get(key);
    if (last && now < last.until) {
      last.more += 1;
      return;
    }
    const lately = (sent.get(cause) ?? []).filter((at) => now - at < SAME_ALERT_MS);
    if (now < pausedUntil || lately.length >= MOST_PER_HOUR) {
      recent.set(key, { until: 0, more: (last?.more ?? 0) + 1 });
      return;
    }
    sent.set(cause, [...lately, now]);
    recent.set(key, { until: now + SAME_ALERT_MS, more: 0 });

    const id = crypto.randomUUID().replaceAll("-", "");
    const event = JSON.stringify({
      event_id: id,
      timestamp: now / 1000,
      platform: "node",
      level: "error",
      logger: alert.name,
      environment,
      message: alert.title,
      // With the day: Sentry writes for a new group only, so a problem that lasts writes once a day,
      // and one that comes back after weeks writes again.
      fingerprint: [...fingerprint, new Date(now).toISOString().slice(0, 10)],
      tags: alert.tags,
      extra: { more_since_the_last_alert: last?.more ?? 0 },
    });
    let failure: string | number;
    try {
      const response = await fetch(destination.url, {
        method: "POST",
        headers: {
          "content-type": "application/x-sentry-envelope",
          "x-sentry-auth": `Sentry sentry_version=7, sentry_client=shubo-storefront/1.0, sentry_key=${destination.key}`,
        },
        body: `${JSON.stringify({ event_id: id, sent_at: new Date(now).toISOString() })}\n{"type":"event"}\n${event}\n`,
        redirect: "error",
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      await response.body?.cancel();
      const pause = Math.min(pauseAsked(response), LONGEST_PAUSE_S);
      if (pause > 0) pausedUntil = Math.max(pausedUntil, now + pause * 1000);
      if (response.ok) return;
      failure = response.status;
    } catch (error) {
      failure = error instanceof Error ? error.name : "unknown";
    }
    // It did not arrive, so it counts for nothing but the wait before the next try.
    sent.set(cause, sent.get(cause)?.filter((at) => at !== now) ?? []);
    // Counted for the next one: this alert, those before it, and those while it was on its way.
    const more = 1 + (last?.more ?? 0) + (recent.get(key)?.more ?? 0);
    recent.set(key, { until: now + AFTER_FAILURE_MS, more });
    // Not in ALERTS, so it cannot call itself.
    logEvent("warn", "alert.failed", { alert: alert.name, failure });
  }

  // Outside the request that failed: inside a prerender or a cached function Next.js holds a request
  // back, and forbids the clock and random numbers.
  const outside = AsyncLocalStorage.snapshot();
  return (level, line) => {
    const alert = alertOf(level, line);
    if (!alert) return;
    // The answer to the visitor does not wait for it; on Vercel the function lives until it is sent.
    waitUntil(outside(send, alert));
  };
}

/** Never throws: the start-up check says it when the environment cannot be told. */
function deploymentName(): string {
  try {
    return env.deployment;
  } catch {
    return "unknown";
  }
}

/** At the server's start: from now on the alerts are sent, when `SENTRY_DSN` is set. */
export function startAlerts(): void {
  const dsn = env.sentryDsn;
  const destination = dsn === undefined ? null : parseDsn(dsn);
  onEvent(destination ? alertListener(destination, deploymentName()) : undefined);
  if (destination) logEvent("info", "alerts", { state: "on" });
  else if (dsn === undefined) logEvent("info", "alerts", { state: "off" });
  else logEvent("warn", "alerts", { state: "off", reason: "SENTRY_DSN is not a DSN" });
}

/**
 * An error nobody caught (`onRequestError`). Magento's are logged where they happen, as
 * `magento.error`. Next.js prints the error itself; here only its class and digest are logged, since
 * its message can quote what a visitor typed.
 */
export function reportRequestError(error: unknown, source: string): void {
  const type = error instanceof Error ? error.name : "unknown";
  if (type.startsWith("Magento")) return;
  const digest = (error as { digest?: unknown } | null)?.digest;
  logEvent("error", "request.failed", {
    type: codeName(type) ?? "Error",
    source,
    digest: typeof digest === "string" ? digest : undefined,
  });
}
