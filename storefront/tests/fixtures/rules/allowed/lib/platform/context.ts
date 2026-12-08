type RequestContext = { get?: () => { purge?: unknown } | undefined };

export function hasPurgeApi(): boolean {
  const context = (globalThis as unknown as Record<symbol, RequestContext | undefined>)[
    Symbol.for("@vercel/request-context")
  ];
  return Boolean(context?.get?.()?.purge);
}
