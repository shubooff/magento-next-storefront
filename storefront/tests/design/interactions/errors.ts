import type { Page } from "@playwright/test";

// The drawn error states (spec 11, section 5.3; #409). In a region, every message shown as an
// error, a field's (`FieldError`, `data-slot="field-error"`) or a form's or a line's
// (`role="alert"`), and every message a control of the region names, says it with an icon and
// words; every field's message is named in the `aria-describedby` of a control marked
// `aria-invalid="true"`; and every such control names, in its `aria-describedby`, a message that is
// shown and has words. A region that draws no error passes with nothing to check.

export async function errorFailures(page: Page, root: string): Promise<string[]> {
  return page.evaluate((root) => {
    const failures: string[] = [];
    const scope = document.querySelector(root);
    if (!scope) return [`${root} is not on the page`];
    const shown = (element: Element) =>
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    /**
     * The words of a message: its shown text outside any SVG (an icon's <title> or <desc> is not
     * the message's words), collapsed.
     */
    const words = (element: Element) => {
      const parts: string[] = [];
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (parent && !parent.closest("svg") && shown(parent)) parts.push(node.textContent ?? "");
      }
      return parts.join(" ").replace(/\s+/g, " ").trim();
    };
    const name = (element: Element) => {
      const slot = element.getAttribute("data-slot");
      const label =
        element.getAttribute("aria-label") ??
        (element.id
          ? document.querySelector(`label[for="${CSS.escape(element.id)}"]`)?.textContent
          : null) ??
        words(element).slice(0, 60);
      return `${element.localName}${slot ? `[data-slot="${slot}"]` : ""} "${(label ?? "").trim()}"`;
    };
    const describedBy = (control: Element) =>
      (control.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);

    const invalid = [...scope.querySelectorAll('[aria-invalid="true"]')].filter(shown);
    // The region's messages, and those its invalid controls name (which may sit outside it).
    const messages = [
      ...new Set([
        ...scope.querySelectorAll('[data-slot="field-error"], [role="alert"]'),
        ...invalid
          .flatMap(describedBy)
          .map((id) => document.getElementById(id))
          .filter((element): element is HTMLElement => element !== null)
          .filter((element) => element.matches('[data-slot="field-error"], [role="alert"]')),
      ]),
    ].filter((element) => shown(element) && words(element).length > 0);
    // A message's control may sit outside the region (a region of the message alone).
    const named = new Set(
      [...document.querySelectorAll('[aria-invalid="true"]')].flatMap(describedBy),
    );

    for (const message of messages) {
      const icon = [...message.querySelectorAll("svg")].some(shown);
      if (!icon) failures.push(`error ${name(message)}: no icon beside its words`);
      if (message.matches('[data-slot="field-error"]')) {
        if (!message.id) failures.push(`error ${name(message)}: has no id for a field to name`);
        else if (!named.has(message.id))
          failures.push(
            `error ${name(message)}: no control marked aria-invalid names it in aria-describedby`,
          );
      }
    }
    for (const control of invalid) {
      const ids = describedBy(control);
      if (!ids.length) {
        failures.push(`${name(control)} is aria-invalid with no aria-describedby`);
        continue;
      }
      const targets = ids.map((id) => document.getElementById(id));
      ids.forEach((id, index) => {
        if (!targets[index])
          failures.push(
            `${name(control)}: aria-describedby names #${id}, which is not on the page`,
          );
      });
      const message = targets.find(
        (target) =>
          target &&
          shown(target) &&
          words(target).length > 0 &&
          target.matches('[data-slot="field-error"], [role="alert"]'),
      );
      if (!message)
        failures.push(`${name(control)} is aria-invalid but describes no shown error message`);
    }
    return failures;
  }, root);
}
