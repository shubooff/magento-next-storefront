import { beforeEach, describe, expect, it, vi } from "vitest";

import { isUnavailableError } from "@/components/shell/unavailable-digest";
import { orThrow, settle, settleOr } from "@/lib/cache/failure";
import {
  isTransientMagentoError,
  MagentoBadRequest,
  MagentoForbidden,
  MagentoGraphQLError,
  MagentoServerError,
  MagentoUnauthenticated,
  MagentoUnavailable,
} from "@/lib/magento/magento";
import { isNotFoundError, NotFoundError } from "@/lib/magento/not-found";

// Spec 01, section 3, rule 6 (D-077, #189): a transient Magento failure leaves a cached function as
// a value with a zero lifetime (or as its fallback, kept briefly), and its get* wrapper throws it
// again with its digest. Bugs and misconfiguration are thrown as they are.

const cacheLife = vi.fn();
vi.mock("next/cache", () => ({ cacheLife: (profile: unknown) => cacheLife(profile) }));
vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => cacheLife.mockClear());

const graphqlError = () =>
  new MagentoGraphQLError("errors[]", { operation: "Product" }, [{ message: "internal" }]);

describe("isTransientMagentoError", () => {
  it("recognises a transient failure by its digest, as it arrives across a cache scope", () => {
    for (const error of [
      new MagentoUnavailable("down", { operation: "Product" }),
      graphqlError(),
      new MagentoServerError("500", { operation: "Product", status: 500 }, []),
    ]) {
      expect(isTransientMagentoError(error)).toBe(true);
      expect(isTransientMagentoError({ digest: error.digest })).toBe(true);
    }
  });

  it("does not take a bug, misconfiguration or other errors for one", () => {
    const op = { operation: "Product" };
    expect(isTransientMagentoError(new MagentoBadRequest("400", op, []))).toBe(false);
    expect(isTransientMagentoError(new MagentoForbidden("403", op))).toBe(false);
    expect(isTransientMagentoError(new MagentoUnauthenticated("401", op))).toBe(false);
    for (const category of ["graphql-input", "graphql-authorization", "graphql-authentication"]) {
      const error = new MagentoGraphQLError("errors[]", op, [{ message: "no", category }]);
      expect(isTransientMagentoError(error)).toBe(false);
    }
    expect(isTransientMagentoError(new Error("bug"))).toBe(false);
    expect(isTransientMagentoError(new NotFoundError("none"))).toBe(false);
    expect(isTransientMagentoError({ digest: "2983376357" })).toBe(false);
    expect(isTransientMagentoError(null)).toBe(false);
  });
});

describe("settle", () => {
  it("passes a value through and keeps the entry's own lifetime", async () => {
    expect(await settle(Promise.resolve(42))).toEqual({ ok: true, value: 42 });
    expect(cacheLife).not.toHaveBeenCalled();
  });

  it("keeps a value marked incomplete as briefly as a failure (D-117), and only that one", async () => {
    const page = { html: "<p>x</p>", incomplete: true as const };
    expect(await settle(Promise.resolve(page))).toEqual({ ok: true, value: page });
    expect(cacheLife).toHaveBeenCalledWith({ stale: 300, revalidate: 60, expire: 300 });
    cacheLife.mockClear();
    await settle(Promise.resolve({ html: "<p>x</p>" }));
    await settle(Promise.resolve(null));
    expect(cacheLife).not.toHaveBeenCalled();
  });

  it("returns a Magento failure with a zero lifetime instead of throwing it", async () => {
    const error = graphqlError();
    const settled = await settle(Promise.reject(error));
    expect(settled).toEqual({
      ok: false,
      failure: {
        name: "MagentoGraphQLError",
        message: "errors[]",
        digest: error.digest,
        operation: "Product",
        status: undefined,
      },
    });
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith({ stale: 0, revalidate: 0, expire: 0 });
  });

  it("returns NotFoundError with a lifetime a prerender keeps, and orThrow throws it again", async () => {
    const notFound = new NotFoundError("none");
    const settled = await settle<never>(Promise.reject(notFound));
    expect(settled).toMatchObject({ ok: false, failure: { digest: notFound.digest, status: 404 } });
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith({ stale: 300, revalidate: 60, expire: 300 });
    expect(() => orThrow(settled)).toThrow(expect.objectContaining({ digest: notFound.digest }));
    expect(isNotFoundError({ digest: notFound.digest })).toBe(true);
  });

  it("throws bugs and misconfiguration as they are", async () => {
    const forbidden = new MagentoForbidden("403", { operation: "Product" });
    await expect(settle(Promise.reject(forbidden))).rejects.toBe(forbidden);
    const bug = new TypeError("bug");
    await expect(settle(Promise.reject(bug))).rejects.toBe(bug);
    expect(cacheLife).not.toHaveBeenCalled();
  });
});

describe("settleOr", () => {
  it("passes a value through and keeps the entry's own lifetime", async () => {
    expect(await settleOr(Promise.resolve("en-US"), null)).toBe("en-US");
    expect(cacheLife).not.toHaveBeenCalled();
  });

  it("gives the fallback for a transient failure, with a lifetime a prerender still keeps", async () => {
    const down = new MagentoUnavailable("down", { operation: "StoreConfig" });
    expect(await settleOr(Promise.reject(down), null)).toBeNull();
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith({ stale: 300, revalidate: 60, expire: 300 });
  });

  it("throws other errors", async () => {
    const bug = new TypeError("bug");
    await expect(settleOr(Promise.reject(bug), null)).rejects.toBe(bug);
  });
});

describe("orThrow", () => {
  it("returns the value", () => {
    expect(orThrow({ ok: true, value: "x" })).toBe("x");
  });

  it("throws the failure with its digest, so boundaries still tell an outage apart", async () => {
    const unavailable = new MagentoUnavailable("down", { operation: "Navigation" });
    const settled = await settle<never>(Promise.reject(unavailable));
    let thrown: unknown;
    try {
      orThrow(settled);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      name: "MagentoUnavailable",
      message: "Navigation: down",
      operation: "Navigation",
    });
    expect(isUnavailableError(thrown)).toBe(true);
    expect(isTransientMagentoError(thrown)).toBe(true);
  });
});
