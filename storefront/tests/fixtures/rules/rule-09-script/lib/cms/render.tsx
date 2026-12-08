import { createElement } from "react";

export function render(html: string) {
  return createElement("div", { dangerouslySetInnerHTML: { __html: html } });
}
