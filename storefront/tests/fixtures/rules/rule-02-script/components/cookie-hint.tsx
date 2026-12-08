"use client";

// Rule 2: the browser's cookies, outside lib/session/.
export function CookieHint() {
  const hint = document.cookie.includes("sf_cart_lines=");
  return <span>{hint ? "yes" : "no"}</span>;
}
