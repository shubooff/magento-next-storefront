import type { Metadata } from "next";

import { en } from "@/messages/en";

// The editor's own layout (spec 04, section 6): none of the shop's chrome, never indexed. Every
// route in it is reached by a full page load.
export const metadata: Metadata = {
  title: en.editor.title,
  robots: { index: false, follow: false },
};

export default function EditorLayout({ children }: LayoutProps<"/[store]">) {
  return <div className="min-h-dvh bg-background text-foreground">{children}</div>;
}
