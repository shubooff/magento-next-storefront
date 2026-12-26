### 2026-12-26 — #781, #784 The space in "40 %" and the category tiles' focus frame

**#781, the cause.** The Banner sets "40 %" in the figure face, and that face draws a space as wide as a digit. In the sale's sentence the space measured 9.61 px, and the sentence's own spaces about 3.4 px. An amount inside a sentence is now `SentenceFigure` (`components/ui/sentence-figure.tsx`): its digits and its sign stay in the figure face, a space between them takes the text's face (3.36 px). It is used wherever a sentence holds an amount that can have a space: the blocks' and the slots' text (`FigureText`: Banner, Notice, the announcement bar, the delivery note) and the checkout's two sentences with a total ("20,00 €" in a German store). An amount without a space renders the same markup as before. Prices that stand alone (cards, totals, tables) are not sentences and keep the figure face.

**Found in the review of #796, fixed here:** an amount whose thousands are grouped with a space ("1 234,00 €", "$1 000") was cut in two, its first digits left in the text's face. The design preview shows an amount in a sentence.

**The demo's text** says "40%" in both places that wrote "40 %" (`Shubo_DemoContent`: the home page's sale and the sale's landing block).

**The board.** `Main.dc.html` drew "40 %" too, so it is changed first, as the coordinator's brief on #781 decides: one character in one file. The copy is "North Loom Wireframes · proposal #781 (copy)", <https://claude.ai/artifact/YRAchXPu3Ry74daGXZSm77>, version `1798276278-8094`: all 143 `project/` files of the pinned canvas `1798233966-4c3f`, with that change and the index's title. `Main.dc.html` was `4eea4c8a…b50d` and is `d7ce6c64…76cf`; it was read back and equals what was sent. The coordinator put it on the canvas as version `1798276496-3c05`; every other file there is as pinned. The home and search references were exported by `design-export.yml` (run 51929548016): in them only the sale's sentence changed (341 to 331 px on the desktop boards).

**The recordings** of the demo's changed text are not in this change alone: recording is broken until #800 is fixed, so #799 carries this branch and records once for both (the coordinator). Until then the recorded home page says "40 %", and the `design` job is red in its sale region.

**#784, the cause.** The tiles of "Shop by category" stand side by side with no gap, and a later tile is drawn over an earlier one's frame. A tile with the keyboard's focus is now drawn over its neighbours. The frame itself (2 px, 2 px outside) is the design system's and is unchanged. Light had the same fault as dark, and on a phone the row below also covered the frame's bottom. The home page's other tiles, the brands and the lookbook's linked photos, showed their whole frame before the change too.

**Verified:** the new `tests/e2e/fixture-origin/focus-frame.spec.ts` reads the frame's pixels on all four sides of every category tile, brand and lookbook photo, at 1440 × 900 and 390 × 844, light and dark: its four cases failed before the change (only on the category tiles) and pass with it, on a fixture-origin build in a cloud session's Chromium. The unit test of the space failed before and passes. The widths above were measured on that build. `check:local --commit` passes. Not run against local Magento or staging.

**Changed checks:** the snapshot `cms-unchanged.html` is written again: "40 %" has the inner space's element in nine places, and the category tile its two classes in six.

**Later:** category tiles placed edge to edge ("bleed") reach the window's edge, so the outer side of the first and last tile's frame would lie outside the window (read from the code, not tried). The listing's discount badge writes "−40 %" with a space, beside the sale's "40%".
