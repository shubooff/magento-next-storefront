"use client";

import { useEffect } from "react";

import { repairSession } from "@/lib/customer/action";

/**
 * Asks `repairSession` once to clear a session cookie the page could not use (spec 05, section 3,
 * Expiry): the proxy let the request through because the cookie was there.
 */
export function SessionRepair() {
  useEffect(() => {
    void repairSession();
  }, []);
  return null;
}
