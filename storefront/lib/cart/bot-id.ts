// The bot check's client half (spec 05, section 3; D-111), kept to the coupon's own request. Vercel
// BotID's `initBotId` replaces `window.fetch` with one that holds every matching POST until its
// challenge script has answered, and a Server Action always posts to the page's own path, so it
// cannot be narrowed to one action by path. So the replacement is taken out of `window.fetch` as
// soon as it is made and put back only for the coupon's request. A request that fails through it
// (the challenge script blocked, which botid answers with a rejection once and with a promise that
// never settles after that) turns it off for the tab: the coupon then goes without the proof and
// the server refuses it as a bot, with a message, while the cart's other actions are never held.

type Fetch = typeof fetch;

export type BotIdLoader = () => Promise<{
  initBotId: (options: { protect: { path: string; method: string }[] }) => void;
}>;

export type BotIdGuard = {
  /** Loads and starts the client half once (a coupon field's first focus). */
  start(): Promise<void>;
  /** Sends `request` with the client half in place, when it is. */
  send<T>(request: () => Promise<T>): Promise<T>;
};

/** `host` is where `fetch` lives: `window` in the shop, a stand-in in tests. */
export function createBotIdGuard(load: BotIdLoader, host: { fetch: Fetch }): BotIdGuard {
  let checked: Fetch | null = null;
  let broken = false;
  let started: Promise<void> | null = null;

  function start(): Promise<void> {
    started ??= load()
      .then(({ initBotId }) => {
        const plain = host.fetch;
        initBotId({ protect: [{ path: "/*", method: "POST" }] });
        checked = host.fetch === plain ? null : host.fetch;
        host.fetch = plain;
      })
      .catch(() => {
        broken = true;
      });
    return started;
  }

  return {
    start,
    async send(request) {
      await start();
      if (broken || !checked) return request();
      const plain = host.fetch;
      host.fetch = checked;
      try {
        return await request();
      } catch (error) {
        broken = true;
        throw error;
      } finally {
        host.fetch = plain;
      }
    },
  };
}
