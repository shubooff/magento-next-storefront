import { connection } from "next/server";
import type { ReactNode } from "react";

import { orNotFound } from "@/components/shell/static-params";
import { orThrow, settle, settleBriefly, settleOr } from "@/lib/cache/failure";
import type { Settled } from "@/lib/cache/failure";
import { MagentoGraphQLError, MagentoUnavailable } from "@/lib/magento/magento";
import { NotFoundError } from "@/lib/magento/not-found";

// Components that fail at request time, for tests/e2e/error-boundaries.spec.ts. connection() keeps
// them out of the prerender, where a throw would fail the build. The Shell* components below have
// no connection(): their cached reads fail in the build's prerender and on every request, the way a
// get* function settles a Magento failure (lib/cache/failure.ts; #189).

export async function Unavailable(): Promise<ReactNode> {
  await connection();
  throw new MagentoUnavailable("Fixture: Magento unavailable", { operation: "fixture" });
}

async function getUnavailable(key: string): Promise<string> {
  "use cache: remote";
  throw new MagentoUnavailable(`Fixture: Magento unavailable (${key})`, { operation: "fixture" });
}

/** The same failure from inside a cached function, the way every get* function would see it. */
export async function CachedUnavailable() {
  await connection();
  return <p>{await getUnavailable("cached")}</p>;
}

export async function Broken(): Promise<ReactNode> {
  await connection();
  throw new Error("Fixture: unexpected error");
}

export async function Fine() {
  await connection();
  return <p data-testid="fine">Fine</p>;
}

async function getMissing(key: string): Promise<string> {
  "use cache: remote";
  throw new NotFoundError(`Fixture: no entity ${key}`);
}

/** A get* function reporting a missing entity from inside its cache scope, as a page sees it. */
export async function CachedNotFound() {
  await connection();
  return <p>{await orNotFound("missing", () => getMissing("missing"))}</p>;
}

async function getShellUnavailable(key: string): Promise<Settled<string>> {
  "use cache: remote";
  return settle(
    Promise.reject(
      new MagentoUnavailable(`Fixture: Magento unavailable (${key})`, { operation: "fixture" }),
    ),
  );
}

async function getShellGraphQLError(key: string): Promise<Settled<string>> {
  "use cache: remote";
  return settle(
    Promise.reject(
      new MagentoGraphQLError(`Fixture: errors[] (${key})`, { operation: "fixture" }, [
        { message: "Fixture: internal error", category: "internal" },
      ]),
    ),
  );
}

async function getShellFine(key: string): Promise<Settled<string>> {
  "use cache: remote";
  return settle(Promise.resolve(`Fine (${key})`));
}

async function getBlockUnavailable(key: string): Promise<Settled<string>> {
  "use cache: remote";
  return settleBriefly(
    Promise.reject(
      new MagentoUnavailable(`Fixture: Magento unavailable (${key})`, { operation: "fixture" }),
    ),
  );
}

/** A CMS block whose cached read fails with MagentoUnavailable, kept briefly (settleBriefly, D-112). */
export async function BlockUnavailable() {
  return <p>{orThrow(await getBlockUnavailable("block"))}</p>;
}

/** A CMS block whose render throws an error that is not Magento's (a bug, bad props), every time. */
export function BlockThrows(): ReactNode {
  throw new Error("Fixture: block render failed");
}

/** A shell hole whose cached read fails with MagentoUnavailable, in the prerender and later. */
export async function ShellUnavailable() {
  return <p>{orThrow(await getShellUnavailable("shell"))}</p>;
}

/** A shell hole whose cached read answers errors[], in the prerender and later. */
export async function ShellGraphQLError() {
  return <p>{orThrow(await getShellGraphQLError("shell"))}</p>;
}

/** A shell hole whose cached read succeeds: it stays in the static shell. */
export async function ShellFine() {
  return <p data-testid="shell-fine">{orThrow(await getShellFine("shell"))}</p>;
}

async function getShellFallback(key: string): Promise<string> {
  "use cache: remote";
  return settleOr(
    Promise.reject(
      new MagentoUnavailable(`Fixture: Magento unavailable (${key})`, { operation: "fixture" }),
    ),
    `Fallback (${key})`,
  );
}

/** A read with a fallback of its own (as the store chrome has): the fallback is in the shell. */
export async function ShellFallback() {
  return <p data-testid="shell-fallback">{await getShellFallback("shell")}</p>;
}
