"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * A script in the server's HTML only (#432): in a render on the client (a client-side navigation)
 * a script never runs, and React warns about one. The code comes as a prop, so it is in the HTML
 * of the pages that use it and not in a chunk every CMS route loads (#277). React writes a script's
 * text as it is (it escapes only a closing tag). Keep the code static, so a hash-based Content
 * Security Policy can allow it (spec 10 section 1, item 5).
 */
export function ServerScript({ code }: { code: string }) {
  const serverHtml = useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
  return serverHtml ? <script>{code}</script> : null;
}
