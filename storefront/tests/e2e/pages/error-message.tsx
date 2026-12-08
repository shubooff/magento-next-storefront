"use client";

import { ErrorMessage } from "@/components/shell/error-view";

/** The error view's message with a retry, for error-board.test (a server page cannot pass one). */
export function ErrorBoardMessage() {
  return <ErrorMessage retry={() => window.location.reload()} />;
}
