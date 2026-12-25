import { describe, expect, it } from "vitest";

import { seal, unseal } from "@/lib/session/seal";

const SECRET = "a".repeat(32) + "current";
const PREVIOUS = "b".repeat(32) + "previous";
const OTHER = "c".repeat(32) + "unrelated";

const NOW = Date.UTC(2026, 10, 21, 12) / 1000;
const LATER = NOW + 3600;
const data = { token: "jwt.value.here", expiresAt: LATER, customerId: 7 };

const sealed = (secret = SECRET, name = "sf_session", expiresAt = LATER) =>
  seal(name, data, { secret, expiresAt });

const open = (value: string, options: { secrets?: string[]; name?: string; now?: number } = {}) =>
  unseal(options.name ?? "sf_session", value, {
    secrets: options.secrets ?? [SECRET],
    now: (options.now ?? NOW) * 1000,
  });

function flip(value: string, index: number): string {
  const char = value[index] === "A" ? "B" : "A";
  return value.slice(0, index) + char + value.slice(index + 1);
}

describe("seal and unseal", () => {
  it("round-trips the data", async () => {
    await expect(open(await sealed())).resolves.toEqual(data);
  });

  it("writes the v1 format with a fresh IV every time", async () => {
    const [a, b] = await Promise.all([sealed(), sealed()]);
    expect(a).toMatch(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
    expect(a.split(".")[1]).not.toBe(b.split(".")[1]);
    // The whole token, in the decoded bytes: a few letters turn up in random text by chance.
    const bytes = Buffer.from(a.split(".")[2]!, "base64url").toString("latin1");
    expect(bytes).not.toContain(data.token);
  });

  it("refuses an expiry that is not whole Unix seconds", async () => {
    await expect(seal("sf_cart", {}, { secret: SECRET, expiresAt: 1.5 })).rejects.toThrow(
      RangeError,
    );
  });
});

describe("tamper rejection", () => {
  it.each([
    ["the ciphertext", (v: string) => flip(v, v.length - 30)],
    ["the authentication tag", (v: string) => flip(v, v.length - 2)],
    ["the IV", (v: string) => flip(v, 5)],
    ["the version", (v: string) => `v2${v.slice(2)}`],
    ["a truncated value", (v: string) => v.slice(0, -4)],
    ["an extra part", (v: string) => `${v}.x`],
    ["base64 padding on the IV", (v: string) => `${v.slice(0, 19)}=${v.slice(19)}`],
  ])("rejects a change to %s", async (_, change) => {
    await expect(open(change(await sealed()))).resolves.toBeNull();
  });

  it.each(["", "garbage", "v1..", "v1.AAAA.AAAA", "v1.!!!.???"])("rejects %j", async (value) => {
    await expect(open(value)).resolves.toBeNull();
  });

  it("rejects a value sealed for another cookie", async () => {
    await expect(open(await sealed(SECRET, "sf_cart"))).resolves.toBeNull();
  });

  it("rejects a value sealed with an unknown secret", async () => {
    await expect(open(await sealed(OTHER))).resolves.toBeNull();
  });
});

describe("expiry", () => {
  it("accepts a value until the second before it expires", async () => {
    await expect(open(await sealed(), { now: LATER - 1 })).resolves.toEqual(data);
  });

  it("rejects a value at and after its expiry", async () => {
    const value = await sealed();
    await expect(open(value, { now: LATER })).resolves.toBeNull();
    await expect(open(value, { now: LATER + 86_400 })).resolves.toBeNull();
  });
});

describe("secret rotation", () => {
  it("reads a value sealed with the previous secret", async () => {
    const old = await sealed(PREVIOUS);
    await expect(open(old, { secrets: [SECRET, PREVIOUS] })).resolves.toEqual(data);
  });

  it("does not read it once the previous secret is removed", async () => {
    const old = await sealed(PREVIOUS);
    await expect(open(old, { secrets: [SECRET] })).resolves.toBeNull();
  });

  it("still reads values sealed with the current secret", async () => {
    await expect(open(await sealed(), { secrets: [SECRET, PREVIOUS] })).resolves.toEqual(data);
  });

  it("still enforces expiry on a value sealed with the previous secret", async () => {
    const old = await sealed(PREVIOUS);
    await expect(open(old, { secrets: [SECRET, PREVIOUS], now: LATER })).resolves.toBeNull();
  });
});
