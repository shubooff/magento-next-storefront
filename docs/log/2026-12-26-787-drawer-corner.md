### 2026-12-26 — #787, #793 The drawers' close button in the corner, and the phone menu's groups

**Done:** D-252. The close button of the cart drawer and the phone menu stands 16 px from the right edge. In the phone menu "Clothing" and "Shoes" are stronger than what is inside them, which is indented; "Clothing" stays a link. The boards came first, in a private copy ("North Loom Wireframes · proposal #787 (copy)"): `CartDrawer.dc.html` and `Header.dc.html`. They go onto the canvas, with the pull and the export of every page, in the design pull request of #778's session, which merges this branch: until then `design` is red here, because the references still show the old boards.

**Verified** in a cloud session's Chromium on fixture-origin builds: four new browser tests (`drawers.spec.ts`: the corner of the cart drawer on a phone and the desktop, of the menu and of the filter drawer; the groups' weight, colour, indent and link), which fail without the change; and the header, cart, keyboard and narrow-window specs. The boards were measured before and after in the same Chromium, not the pinned image. Not run here: the design tests against the new boards.

The unit test of `drawerLinks` went with the function; that every category stays reachable is now checked in the browser.
