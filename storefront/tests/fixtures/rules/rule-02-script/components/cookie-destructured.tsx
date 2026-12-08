"use client";

// Rule 2: the browser's cookies destructured from the document, outside lib/session/.
export function CookieDestructured() {
  const { cookie } = document;
  return <span>{cookie.length}</span>;
}
