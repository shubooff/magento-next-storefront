"use client";

import { useEffect } from "react";

/**
 * Spec 05 check 4: an account page the browser restores from its back-forward cache (Back after
 * signing out) loads again instead, so the proxy decides: without a session it goes to sign-in, and
 * no customer data from before is shown.
 */
export function BackGuard() {
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  return null;
}
