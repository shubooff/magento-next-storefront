// The only reader of process.env at runtime (spec 00 rule 11). Variables: spec 09 section 5.
// Error messages name the variable and never include its value.

export type Deployment = "local" | "ci" | "preview" | "staging" | "production";

type Kind =
  | "url"
  | "origin"
  | "exactOrigin"
  | "originSecret"
  | "secret"
  | "redisUrl"
  | "currency"
  | "flag"
  | "seconds";

type Variable = {
  kind: Kind;
  requiredIn: readonly Deployment[];
  /** Changes build output, so `next build` checks it too. */
  atBuild?: true;
};

const EVERYWHERE: readonly Deployment[] = ["local", "ci", "preview", "staging", "production"];
const EXCEPT_CI: readonly Deployment[] = ["local", "preview", "staging", "production"];
const STAGING_AND_PRODUCTION: readonly Deployment[] = ["staging", "production"];
const OPTIONAL: readonly Deployment[] = [];
const ON_VERCEL: readonly Deployment[] = ["preview", "staging", "production"];

const VARIABLES = {
  MAGENTO_GRAPHQL_URL: { kind: "url", requiredIn: EVERYWHERE, atBuild: true },
  MAGENTO_ORIGIN: { kind: "exactOrigin", requiredIn: EXCEPT_CI, atBuild: true },
  MAGENTO_MEDIA_ORIGIN: { kind: "origin", requiredIn: EVERYWHERE, atBuild: true },
  ORIGIN_SECRET: { kind: "originSecret", requiredIn: EXCEPT_CI, atBuild: true },
  STORE_CURRENCY: { kind: "currency", requiredIn: EVERYWHERE, atBuild: true },
  // On a preview other than staging it is derived from VERCEL_URL when unset.
  STOREFRONT_ORIGIN: {
    kind: "origin",
    requiredIn: ["local", "ci", "staging", "production"],
    atBuild: true,
  },
  SESSION_SEAL_SECRET: { kind: "secret", requiredIn: EVERYWHERE },
  SESSION_SEAL_SECRET_PREVIOUS: { kind: "secret", requiredIn: OPTIONAL },
  REDIS_URL: { kind: "redisUrl", requiredIn: EVERYWHERE },
  REVALIDATE_HMAC_SECRET: { kind: "secret", requiredIn: STAGING_AND_PRODUCTION },
  REVALIDATE_HMAC_SECRET_PREVIOUS: { kind: "secret", requiredIn: OPTIONAL },
  EDITOR_HMAC_SECRET: { kind: "secret", requiredIn: OPTIONAL },
  OPS_TOKEN: { kind: "secret", requiredIn: STAGING_AND_PRODUCTION },
  DESIGN_PREVIEW: { kind: "flag", requiredIn: OPTIONAL },
  HTML_IMAGE_SIZES_OFF: { kind: "flag", requiredIn: OPTIONAL, atBuild: true },
  CSP_REPORT_ONLY: { kind: "flag", requiredIn: OPTIONAL, atBuild: true },
  ROUTE_CACHE_FRESH_SECONDS: { kind: "seconds", requiredIn: OPTIONAL },
} as const satisfies Record<string, Variable>;

type Name = keyof typeof VARIABLES;

// One reader per variable, so a getter reads only its own.
const READERS: Record<Name, () => string | undefined> = {
  MAGENTO_GRAPHQL_URL: () => process.env.MAGENTO_GRAPHQL_URL,
  MAGENTO_ORIGIN: () => process.env.MAGENTO_ORIGIN,
  MAGENTO_MEDIA_ORIGIN: () => process.env.MAGENTO_MEDIA_ORIGIN,
  ORIGIN_SECRET: () => process.env.ORIGIN_SECRET,
  STORE_CURRENCY: () => process.env.STORE_CURRENCY,
  STOREFRONT_ORIGIN: () => process.env.STOREFRONT_ORIGIN,
  SESSION_SEAL_SECRET: () => process.env.SESSION_SEAL_SECRET,
  SESSION_SEAL_SECRET_PREVIOUS: () => process.env.SESSION_SEAL_SECRET_PREVIOUS,
  REDIS_URL: () => process.env.REDIS_URL,
  REVALIDATE_HMAC_SECRET: () => process.env.REVALIDATE_HMAC_SECRET,
  REVALIDATE_HMAC_SECRET_PREVIOUS: () => process.env.REVALIDATE_HMAC_SECRET_PREVIOUS,
  EDITOR_HMAC_SECRET: () => process.env.EDITOR_HMAC_SECRET,
  OPS_TOKEN: () => process.env.OPS_TOKEN,
  DESIGN_PREVIEW: () => process.env.DESIGN_PREVIEW,
  HTML_IMAGE_SIZES_OFF: () => process.env.HTML_IMAGE_SIZES_OFF,
  CSP_REPORT_ONLY: () => process.env.CSP_REPORT_ONLY,
  ROUTE_CACHE_FRESH_SECONDS: () => process.env.ROUTE_CACHE_FRESH_SECONDS,
};

export class EnvError extends Error {
  override name = "EnvError";
}

const MIN_SECRET_LENGTH = 32;

/** Which environment this process runs in. Staging is the preview of the `staging` branch. */
export function currentDeployment(): Deployment {
  const target = process.env.VERCEL_TARGET_ENV;
  if (target === "production") return "production";
  if (target === "preview") {
    return process.env.VERCEL_GIT_COMMIT_REF === "staging" ? "staging" : "preview";
  }
  if (target === undefined || target === "" || target === "development") {
    const ci = process.env.CI;
    return ci && ci !== "false" && ci !== "0" ? "ci" : "local";
  }
  throw new EnvError("VERCEL_TARGET_ENV has a value other than production, preview or development");
}

// Returns the normalised value, or a reason that completes "<NAME> ...".
function parse(kind: Kind, value: string, deployment: Deployment): string | { problem: string } {
  if (value !== value.trim()) return { problem: "has leading or trailing whitespace" };
  switch (kind) {
    case "url":
    case "origin":
    case "exactOrigin": {
      let url: URL;
      try {
        url = new URL(value);
      } catch {
        return { problem: "is not an absolute URL" };
      }
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        return { problem: "is not an http or https URL" };
      }
      if (url.protocol !== "https:" && ON_VERCEL.includes(deployment)) {
        return { problem: "must be https on Vercel" };
      }
      if (url.username || url.password) return { problem: "must not contain credentials" };
      if (url.search || url.hash || value.endsWith("?") || value.endsWith("#")) {
        return { problem: "must not contain a query or fragment" };
      }
      if (kind === "url") return url.href;
      if (url.pathname !== "/") return { problem: "must be an origin, without a path" };
      // vercel.ts's route takes the variable as it is written: a last slash would be a second one.
      if (kind === "exactOrigin" && value !== url.origin) {
        return {
          problem: "must be written as an origin: lower case, no default port, no slash at the end",
        };
      }
      return url.origin;
    }
    case "originSecret":
      // Magento's edge accepts exactly this shape (magento/docker/edge/40-origin-secret.sh).
      return /^[0-9a-f]{64,128}$/.test(value)
        ? value
        : { problem: "must be 64 to 128 lowercase hexadecimal characters" };
    case "currency":
      // Magento compares the Content-Currency header with the store's allowed currencies.
      return /^[A-Z]{3}$/.test(value)
        ? value
        : { problem: "must be an ISO 4217 code of three uppercase letters" };
    case "secret":
      if (/\s/.test(value)) return { problem: "must not contain whitespace" };
      return value.length >= MIN_SECRET_LENGTH
        ? value
        : { problem: `must be at least ${MIN_SECRET_LENGTH} characters long` };
    case "flag":
      return value === "1" ? value : { problem: 'must be "1" or unset' };
    case "seconds":
      return /^[1-9][0-9]{0,4}$/.test(value)
        ? value
        : { problem: "must be a whole number of seconds from 1 to 99999" };
    case "redisUrl": {
      let url: URL;
      try {
        url = new URL(value);
      } catch {
        return { problem: "is not an absolute URL" };
      }
      return url.protocol === "redis:" || url.protocol === "rediss:"
        ? value
        : { problem: "is not a redis:// or rediss:// URL" };
    }
  }
}

type Checked = { value: string | undefined } | { problem: string };

function check(name: Name, raw: string | undefined, deployment: Deployment): Checked {
  const variable: Variable = VARIABLES[name];
  if (raw === undefined || raw === "") {
    return variable.requiredIn.includes(deployment)
      ? { problem: `${name} is required (${deployment}) and is not set` }
      : { value: undefined };
  }
  const parsed = parse(variable.kind, raw, deployment);
  return typeof parsed === "string" ? { value: parsed } : { problem: `${name} ${parsed.problem}` };
}

function derivedStorefrontOrigin(deployment: Deployment): string | undefined {
  if (deployment !== "preview") return undefined;
  const host = process.env.VERCEL_URL;
  return host && /^[a-z0-9.-]+$/i.test(host) ? `https://${host}` : undefined;
}

function value(name: Name): string | undefined {
  const deployment = currentDeployment();
  let raw = READERS[name]();
  if (name === "STOREFRONT_ORIGIN" && !raw) raw = derivedStorefrontOrigin(deployment);
  const result = check(name, raw, deployment);
  if ("problem" in result) throw new EnvError(result.problem);
  if (name === "STOREFRONT_ORIGIN" && result.value === undefined) {
    throw new EnvError("STOREFRONT_ORIGIN is not set and cannot be derived from VERCEL_URL");
  }
  return result.value;
}

function requiredValue(name: Name): string {
  const result = value(name);
  if (result === undefined) throw new EnvError(`${name} is required and is not set`);
  return result;
}

/**
 * Checks the variables for the current deployment and throws one error naming each problem:
 * every variable when the server starts (instrumentation.ts), the build-time ones when
 * `next build` runs (next.config.ts).
 */
export function validateEnv(phase: "runtime" | "build" = "runtime"): void {
  const deployment = currentDeployment();
  const values = Object.fromEntries(
    (Object.keys(READERS) as Name[]).map((name) => [name, READERS[name]()]),
  ) as Record<Name, string | undefined>;
  if (!values.STOREFRONT_ORIGIN) values.STOREFRONT_ORIGIN = derivedStorefrontOrigin(deployment);
  const problems: string[] = [];
  for (const name of Object.keys(VARIABLES) as Name[]) {
    const variable: Variable = VARIABLES[name];
    if (phase === "build" && !variable.atBuild) continue;
    const result = check(name, values[name], deployment);
    if ("problem" in result) problems.push(result.problem);
  }
  if (deployment === "preview" && !values.STOREFRONT_ORIGIN) {
    problems.push("STOREFRONT_ORIGIN is not set and cannot be derived from VERCEL_URL");
  }
  if (problems.length > 0) {
    throw new EnvError(
      `Invalid environment (${deployment}, ${phase}):\n${problems.map((p) => `- ${p}`).join("\n")}`,
    );
  }
}

/**
 * Typed access to the configuration. Each getter checks its variable when read, so a value
 * required in the current deployment is a string; one required only elsewhere may be undefined.
 */
export const env = {
  get deployment(): Deployment {
    return currentDeployment();
  },
  get isProduction(): boolean {
    return currentDeployment() === "production";
  },
  get magentoGraphqlUrl(): string {
    return requiredValue("MAGENTO_GRAPHQL_URL");
  },
  /** Unset only in CI. */
  get magentoOrigin(): string | undefined {
    return value("MAGENTO_ORIGIN");
  },
  get magentoMediaOrigin(): string {
    return requiredValue("MAGENTO_MEDIA_ORIGIN");
  },
  /** Unset only in CI, where the fixture origin does not check it. */
  get originSecret(): string | undefined {
    return value("ORIGIN_SECRET");
  },
  /** The store's currency, sent as Content-Currency on every Magento request (D-045). */
  get storeCurrency(): string {
    return requiredValue("STORE_CURRENCY");
  },
  get storefrontOrigin(): string {
    return requiredValue("STOREFRONT_ORIGIN");
  },
  get sessionSealSecret(): string {
    return requiredValue("SESSION_SEAL_SECRET");
  },
  get sessionSealSecretPrevious(): string | undefined {
    return value("SESSION_SEAL_SECRET_PREVIOUS");
  },
  /**
   * Whether Server Actions run Vercel BotID's check (spec 05, section 3; D-111): on Vercel only.
   * BotID's server half asks Vercel's API with the deployment's OIDC token, which exists only
   * there; elsewhere (local, CI, the browser tests) there is nothing to ask, and the client half is
   * not loaded either.
   */
  get botCheck(): boolean {
    return ON_VERCEL.includes(currentDeployment());
  },
  /** The design-system preview (/design-preview) is served: DESIGN_PREVIEW=1 on a local deployment only. */
  get designPreview(): boolean {
    return currentDeployment() === "local" && value("DESIGN_PREVIEW") === "1";
  },
  /**
   * Whether an image in Magento's HTML without a size is measured from its file (D-117). Test only:
   * HTML_IMAGE_SIZES_OFF=1 turns it off on a local or CI deployment (the fixture-origin build, whose
   * HTML must not depend on whether local Magento's `/media/` answers); ignored on Vercel.
   */
  get measureHtmlImages(): boolean {
    const deployment = currentDeployment();
    const off = value("HTML_IMAGE_SIZES_OFF") === "1";
    return !(off && (deployment === "local" || deployment === "ci"));
  },
  /**
   * CSP_REPORT_ONLY=1 at build time: the browser reports what the Content Security Policy refuses and
   * blocks nothing. The way back when the policy breaks a shop (docs/RUNBOOK.md, section 4).
   */
  get cspReportOnly(): boolean {
    return value("CSP_REPORT_ONLY") === "1";
  },
  /**
   * Test only (local and CI): replaces the route cache's freshness times and the in-process route map's
   * lifetime, so a browser test can let entries go stale (spec 02, check 8). Ignored on Vercel.
   */
  get routeCacheFreshSeconds(): number | undefined {
    const deployment = currentDeployment();
    if (deployment !== "local" && deployment !== "ci") return undefined;
    const seconds = value("ROUTE_CACHE_FRESH_SECONDS");
    return seconds === undefined ? undefined : Number(seconds);
  },
  /**
   * Separates the route cache's keys between environments that share one Vercel cache scope
   * (spec 02, section 6): "production", the branch on a preview (staging included), "local" elsewhere.
   */
  get routeCacheScope(): string {
    const deployment = currentDeployment();
    if (deployment === "production") return "production";
    if (deployment === "preview" || deployment === "staging") {
      return process.env.VERCEL_GIT_COMMIT_REF || deployment;
    }
    return "local";
  },
  get redisUrl(): string {
    return requiredValue("REDIS_URL");
  },
  /** When unset, the revalidation webhook answers 404. */
  get revalidateHmacSecret(): string | undefined {
    return value("REVALIDATE_HMAC_SECRET");
  },
  get revalidateHmacSecretPrevious(): string | undefined {
    return value("REVALIDATE_HMAC_SECRET_PREVIOUS");
  },
  /** When unset, the editor routes answer 404. */
  get editorHmacSecret(): string | undefined {
    return value("EDITOR_HMAC_SECRET");
  },
  /**
   * Where the alerts go (Sentry's project address; spec 10, section 5), as it is set. Not in
   * VARIABLES, so not checked at the start: a mistake in it must not stop the shop. Who reads it
   * checks it (`lib/platform/alerts.ts`).
   */
  get sentryDsn(): string | undefined {
    return process.env.SENTRY_DSN?.trim() || undefined;
  },
  /** When unset, the manual revalidation and maintenance endpoints answer 404. */
  get opsToken(): string | undefined {
    return value("OPS_TOKEN");
  },
} as const;
