"use client";

import { useState } from "react";

export function ConditionalHook({ open }: { open: boolean }) {
  if (!open) return null;
  const [count, setCount] = useState(0);
  return (
    <button type="button" onClick={() => setCount(count + 1)}>
      {count}
    </button>
  );
}
