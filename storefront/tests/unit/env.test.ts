import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { currentDeployment, env, EnvError, validateEnv } from "@/lib/config/env";

const SECRET = "s".repeat(32);
const ORIGIN_SECRET = "a1".repeat(32);

const LOCAL: Record<string, string> = {
  MAGENTO_GRAPHQL_URL: "http://api.shop.test:8180/graphql",
  MAGENTO_ORIGIN: "http://api.shop.test:8180",
  MAGENTO_MEDIA_ORIGIN: "http://api.shop.test:8180",
  ORIGIN_SECRET,
  STORE_CURRENCY: "USD",
  STOREFRONT_ORIGIN: "http://shop.test:3000",
  SESSION_SEAL_SECRET: SECRET,
  REDIS_URL: "redis://127.0.0.1:6380",
};

const HTTPS: Record<string, string> = {
  ...LOCAL,
  MAGENTO_GRAPHQL_URL: "https://api.example.com/graphql",
  MAGENTO_ORIGIN: "https://api.example.com",
  MAGENTO_MEDIA_ORIGIN: "https://api.example.com",
  STOREFRONT_ORIGIN: "https://www.example.com",
  REDIS_URL: "rediss://default:password@redis.example.com:6379",
};

const ALL_NAMES = [
  "VERCEL_TARGET_ENV",
  "VERCEL_GIT_COMMIT_REF",
  "VERCEL_URL",
  "CI",
  "MAGENTO_GRAPHQL_URL",
  "MAGENTO_ORIGIN",
  "MAGENTO_MEDIA_ORIGIN",
  "ORIGIN_SECRET",
  "STORE_CURRENCY",
  "STOREFRONT_ORIGIN",
  "SESSION_SEAL_SECRET",
  "SESSION_SEAL_SECRET_PREVIOUS",
  "REDIS_URL",
  "REVALIDATE_HMAC_SECRET",
  "REVALIDATE_HMAC_SECRET_PREVIOUS",
  "EDITOR_HMAC_SECRET",
  "OPS_TOKEN",
  "SENTRY_DSN",
  "DESIGN_PREVIEW",
  "HTML_IMAGE_SIZES_OFF",
  "CSP_REPORT_ONLY",
];

function setEnv(values: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
}

function problems(phase?: "runtime" | "build"): string {
  try {
    validateEnv(phase);
  } catch (error) {
    expect(error).toBeInstanceOf(EnvError);
    return (error as Error).message;
  }
  return "";
}

beforeEach(() => {
  for (const name of ALL_NAMES) vi.stubEnv(name, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("currentDeployment", () => {
  it.each([
    [{}, "local"],
    [{ VERCEL_TARGET_ENV: "development" }, "local"],
    [{ CI: "true" }, "ci"],
    [{ CI: "false" }, "local"],
    [{ VERCEL_TARGET_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feature" }, "preview"],
    [{ VERCEL_TARGET_ENV: "preview", VERCEL_GIT_COMMIT_REF: "staging" }, "staging"],
    [{ VERCEL_TARGET_ENV: "production", VERCEL_GIT_COMMIT_REF: "staging" }, "production"],
    [{ VERCEL_TARGET_ENV: "production", CI: "1" }, "production"],
  ] as const)("reads %j as %s", (values, expected) => {
    setEnv(values);
    expect(currentDeployment()).toBe(expected);
  });

  it("rejects an unknown target environment", () => {
    setEnv({ VERCEL_TARGET_ENV: "qa" });
    expect(() => currentDeployment()).toThrow(EnvError);
  });
});

describe("validateEnv", () => {
  it("accepts a complete local environment", () => {
    setEnv(LOCAL);
    expect(problems()).toBe("");
  });

  it.each(Object.keys(LOCAL))("names %s when it is missing locally", (name) => {
    setEnv({ ...LOCAL, [name]: undefined });
    expect(problems()).toContain(`${name} is required (local) and is not set`);
  });

  it("treats an empty value as missing", () => {
    setEnv({ ...LOCAL, REDIS_URL: "" });
    expect(problems()).toContain("REDIS_URL is required");
  });

  it("names every problem at once", () => {
    setEnv({ ...LOCAL, REDIS_URL: undefined, SESSION_SEAL_SECRET: undefined });
    const message = problems();
    expect(message).toContain("REDIS_URL");
    expect(message).toContain("SESSION_SEAL_SECRET");
  });

  it("never includes a value in its message", () => {
    setEnv({ ...LOCAL, SESSION_SEAL_SECRET: "short-secret-value", ORIGIN_SECRET: "NOT-HEX" });
    const message = problems();
    expect(message).toContain("SESSION_SEAL_SECRET must be at least 32 characters long");
    expect(message).toContain("ORIGIN_SECRET must be 64 to 128 lowercase hexadecimal");
    expect(message).not.toContain("short-secret-value");
    expect(message).not.toContain("NOT-HEX");
  });

  it("does not require MAGENTO_ORIGIN or ORIGIN_SECRET in CI", () => {
    setEnv({ ...LOCAL, CI: "true", MAGENTO_ORIGIN: undefined, ORIGIN_SECRET: undefined });
    expect(problems()).toBe("");
  });

  it("requires the webhook secret and ops token on staging and in production", () => {
    for (const target of [
      { VERCEL_TARGET_ENV: "production" },
      { VERCEL_TARGET_ENV: "preview", VERCEL_GIT_COMMIT_REF: "staging" },
    ]) {
      setEnv({ ...HTTPS, ...target });
      const message = problems();
      expect(message).toContain("REVALIDATE_HMAC_SECRET is required");
      expect(message).toContain("OPS_TOKEN is required");
      setEnv({ REVALIDATE_HMAC_SECRET: SECRET, OPS_TOKEN: SECRET });
      expect(problems()).toBe("");
      setEnv({ REVALIDATE_HMAC_SECRET: undefined, OPS_TOKEN: undefined });
    }
  });

  it("leaves the webhook secret and ops token optional on other previews", () => {
    setEnv({ ...HTTPS, VERCEL_TARGET_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feature" });
    expect(problems()).toBe("");
  });

  it("derives STOREFRONT_ORIGIN from VERCEL_URL on a preview other than staging", () => {
    setEnv({
      ...HTTPS,
      STOREFRONT_ORIGIN: undefined,
      VERCEL_TARGET_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature",
      VERCEL_URL: "m2-git-feature-owner.vercel.app",
    });
    expect(problems()).toBe("");
    expect(env.storefrontOrigin).toBe("https://m2-git-feature-owner.vercel.app");
  });

  it("does not derive STOREFRONT_ORIGIN on staging", () => {
    setEnv({
      ...HTTPS,
      REVALIDATE_HMAC_SECRET: SECRET,
      OPS_TOKEN: SECRET,
      STOREFRONT_ORIGIN: undefined,
      VERCEL_TARGET_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "staging",
      VERCEL_URL: "m2-git-staging-owner.vercel.app",
    });
    expect(problems()).toContain("STOREFRONT_ORIGIN is required (staging)");
  });

  it("fails on a preview with neither STOREFRONT_ORIGIN nor VERCEL_URL", () => {
    setEnv({ ...HTTPS, STOREFRONT_ORIGIN: undefined, VERCEL_TARGET_ENV: "preview" });
    expect(problems()).toContain("STOREFRONT_ORIGIN is not set and cannot be derived");
    expect(() => env.storefrontOrigin).toThrow(/STOREFRONT_ORIGIN/);
  });

  it("requires https on Vercel", () => {
    setEnv({ ...LOCAL, VERCEL_TARGET_ENV: "production", REVALIDATE_HMAC_SECRET: SECRET });
    setEnv({ OPS_TOKEN: SECRET });
    const message = problems();
    expect(message).toContain("MAGENTO_GRAPHQL_URL must be https on Vercel");
    expect(message).toContain("STOREFRONT_ORIGIN must be https on Vercel");
  });

  it.each([
    ["MAGENTO_GRAPHQL_URL", "api.shop.test/graphql", "is not an absolute URL"],
    ["MAGENTO_GRAPHQL_URL", "ftp://api.shop.test/graphql", "is not an http or https URL"],
    ["MAGENTO_GRAPHQL_URL", "http://api.shop.test/graphql?x=1", "must not contain a query"],
    ["MAGENTO_GRAPHQL_URL", "http://user:pw@api.shop.test/graphql", "must not contain credentials"],
    ["MAGENTO_ORIGIN", "http://api.shop.test:8180/media", "must be an origin, without a path"],
    ["MAGENTO_ORIGIN", "http://api.shop.test:8180/", "must be written as an origin"],
    ["MAGENTO_ORIGIN", "HTTP://api.shop.test:8180", "must be written as an origin"],
    ["STOREFRONT_ORIGIN", "http://shop.test:3000/#top", "must not contain a query or fragment"],
    ["STOREFRONT_ORIGIN", " http://shop.test:3000", "has leading or trailing whitespace"],
    ["ORIGIN_SECRET", "A1".repeat(32), "must be 64 to 128 lowercase hexadecimal"],
    ["ORIGIN_SECRET", "a1".repeat(31), "must be 64 to 128 lowercase hexadecimal"],
    ["REDIS_URL", "http://127.0.0.1:6380", "is not a redis:// or rediss:// URL"],
    ["STORE_CURRENCY", "usd", "must be an ISO 4217 code of three uppercase letters"],
    ["STORE_CURRENCY", "US", "must be an ISO 4217 code of three uppercase letters"],
    ["SESSION_SEAL_SECRET", `${"s".repeat(16)} ${"s".repeat(16)}`, "must not contain whitespace"],
  ])("rejects %s=%j", (name, value, problem) => {
    setEnv({ ...LOCAL, [name]: value });
    expect(problems()).toContain(`${name} ${problem}`);
  });

  it("checks an optional variable when it is set", () => {
    setEnv({ ...LOCAL, OPS_TOKEN: "too-short" });
    expect(problems()).toContain("OPS_TOKEN must be at least 32 characters long");
  });

  it("checks only the build-time variables during the build", () => {
    setEnv({ ...LOCAL, SESSION_SEAL_SECRET: undefined, REDIS_URL: undefined });
    expect(problems("build")).toBe("");
    setEnv({ MAGENTO_MEDIA_ORIGIN: undefined });
    expect(problems("build")).toContain("MAGENTO_MEDIA_ORIGIN is required (local)");
  });
});

describe("env", () => {
  it("returns normalised values", () => {
    setEnv({ ...LOCAL, MAGENTO_MEDIA_ORIGIN: "HTTP://API.SHOP.TEST:8180/" });
    expect(env.magentoMediaOrigin).toBe("http://api.shop.test:8180");
    expect(env.magentoGraphqlUrl).toBe("http://api.shop.test:8180/graphql");
    expect(env.storefrontOrigin).toBe("http://shop.test:3000");
    expect(env.redisUrl).toBe("redis://127.0.0.1:6380");
    expect(env.deployment).toBe("local");
    expect(env.isProduction).toBe(false);
  });

  it("throws naming a missing required variable when it is read", () => {
    setEnv({ ...LOCAL, REDIS_URL: undefined });
    expect(() => env.redisUrl).toThrow("REDIS_URL is required (local) and is not set");
  });

  it("returns undefined for an unset optional variable", () => {
    setEnv(LOCAL);
    expect(env.opsToken).toBeUndefined();
    expect(env.sessionSealSecretPrevious).toBeUndefined();
  });

  it("returns undefined for ORIGIN_SECRET in CI", () => {
    setEnv({ ...LOCAL, CI: "true", ORIGIN_SECRET: undefined });
    expect(env.originSecret).toBeUndefined();
  });
});

describe("HTML_IMAGE_SIZES_OFF", () => {
  it("turns measuring off only when set to 1 locally or in CI", () => {
    setEnv({ HTML_IMAGE_SIZES_OFF: undefined });
    expect(env.measureHtmlImages).toBe(true);
    setEnv({ HTML_IMAGE_SIZES_OFF: "1" });
    expect(env.measureHtmlImages).toBe(false);
    setEnv({ HTML_IMAGE_SIZES_OFF: "1", CI: "true" });
    expect(env.measureHtmlImages).toBe(false);
    setEnv({ HTML_IMAGE_SIZES_OFF: "1", CI: undefined, VERCEL_TARGET_ENV: "production" });
    expect(env.measureHtmlImages).toBe(true);
  });

  it("rejects any other value", () => {
    setEnv({ HTML_IMAGE_SIZES_OFF: "yes", VERCEL_TARGET_ENV: undefined, CI: undefined });
    expect(() => env.measureHtmlImages).toThrow('HTML_IMAGE_SIZES_OFF must be "1" or unset');
  });
});

describe("DESIGN_PREVIEW", () => {
  it("serves the preview only when set to 1 on a local deployment", () => {
    setEnv({ DESIGN_PREVIEW: undefined });
    expect(env.designPreview).toBe(false);
    setEnv({ DESIGN_PREVIEW: "1" });
    expect(env.designPreview).toBe(true);
    setEnv({ DESIGN_PREVIEW: "1", VERCEL_TARGET_ENV: "production" });
    expect(env.designPreview).toBe(false);
    setEnv({ DESIGN_PREVIEW: "1", VERCEL_TARGET_ENV: undefined, CI: "true" });
    expect(env.designPreview).toBe(false);
  });

  it("rejects any other value", () => {
    setEnv({ DESIGN_PREVIEW: "true", VERCEL_TARGET_ENV: undefined, CI: undefined });
    expect(() => env.designPreview).toThrow('DESIGN_PREVIEW must be "1" or unset');
  });
});

describe("SENTRY_DSN", () => {
  it("is never a reason not to start: the alerts stay off instead", () => {
    setEnv({ ...LOCAL, SENTRY_DSN: "not a DSN" });
    expect(() => validateEnv("runtime")).not.toThrow();
    expect(env.sentryDsn).toBe("not a DSN");
    setEnv({ SENTRY_DSN: " " });
    expect(env.sentryDsn).toBeUndefined();
  });
});
