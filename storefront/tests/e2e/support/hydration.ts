import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";

/**
 * Waits until React has hydrated the element (it has attached its fiber), so a click or typed text
 * reaches React's state. Before that, a native radio or text box takes the input on its own and
 * React then renders its own state over it: the add sends the default.
 */
export async function hydrated(element: Locator): Promise<void> {
  await expect
    .poll(() =>
      element.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactFiber$"))),
    )
    .toBe(true);
}
