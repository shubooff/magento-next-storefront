### 2026-12-26 — #779, #780, #783, #785 The QA agent's bugs in the cart and the drawers

**Done:** all four were seen again on `main` before they were fixed.

- **#779:** the cart drawer slides and fades in on its first opening too. Its code arrives with the cart already open, and Base UI draws a dialog that mounts open in its end place. It is now mounted closed and opened on the next frame, as the full-screen gallery already was. With reduced motion nothing moves, as before.
- **#780:** a discount Magento names only "Discount" is called "Discount" (`lib/cart/discount-label.ts`), also in the checkout, on the confirmation and on the order pages, which put the same words together. Any other name stays in brackets as Magento gives it.
- **#783:** under 280 px a cart line's image, name, total and controls each take a row, the totals' amounts stand under their names, and the cart drawer scrolls as a whole (beside its foot the lines had 44 px of a 422 px window). The line's editor wraps its buttons, and so do the filter and menu drawers' feet when the buttons do not fit. The finding suggested about 260 px; at 260 px the stepper and the totals still stood 2 to 8 px past their column, so it starts at 280. Spec 07 section 6 has the rule.
- **#785:** when the last line goes and the list held the focus, the empty cart's message takes it, so a screen reader reads it. In the drawer it is the dialog that takes the focus, not the message, as the finding had it; on the page there is no dialog. The first version also took the focus when nothing was removed: the page draws the cart it remembers and then reads that it was emptied elsewhere (found in the review). The message shows the focus ring.
- Found in the review too: two discounts with one name had the same React key in the cart's totals; they are told apart by their place now, as in the checkout.

**Verified** in a cloud session's Chromium on fixture-origin builds, not against local Magento (no request changed) and not on a real phone:

- New browser tests: the drawer's transitions on the first and second opening, with and without reduced motion (`cart.spec.ts`); the discount's name (`cart.spec.ts`); the focus (`keyboard.spec.ts`); the cart, its line editor and the three drawers in a 195 × 422 window (`narrow-window.spec.ts`). Each fails without the fix, but for the reduced-motion one, which guards what was right. They passed five times in a row; the test for a cart emptied elsewhere, added after the review, fails with the first version and passed four times.
- The whole fixture-origin suite: 683 passed, before the review's changes; after them the cart and keyboard specs again: 54 passed. Unit tests: 2441 passed, the discount's name among them.
- Pictures of the cart, its drawer, the filters and the menu at 320 and 390 px are byte for byte those of `main`.
- `/cart` loads 290,578 bytes of JavaScript; its budget is 291,840.

**Carried:** #797 (#778) and #794, each with its own log entry. The review of #794 is answered here, in the coordinator's words: `docs/WORKFLOW.md` section 11 says that a picture shows no host or URL of a real server, how it is named, and that an issue links it by the commit's SHA. The 16 pictures already in #778 to #793 are still linked by the branch's name.

**Later:** at 195 px the header cuts the shop's name to a sliver ("N"); the finding does not name it.
