"use client";

import { createContext, use } from "react";
import type { ReactNode } from "react";

// Magento's media origin inside the editor, for showing uploaded images (`cmsImageSrc`). The editor
// page reads it on the server and passes it down; the canvas renders inside this provider.

const MediaOrigin = createContext("");

export function MediaOriginProvider({ origin, children }: { origin: string; children: ReactNode }) {
  return <MediaOrigin value={origin}>{children}</MediaOrigin>;
}

export function useMediaOrigin(): string {
  return use(MediaOrigin);
}
