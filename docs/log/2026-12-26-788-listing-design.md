### 2026-12-26 — #782, #788, #789, #791, #792 Design points of the listings

Five findings of the QA agent (D-246), decided by the coordinator. D-254 has the decisions and what they cost. #787 and #793 (the drawers' close button and the phone menu's groups, the "#779" session's) share the pull of the boards and the export.

- **Boards first:** prepared on this branch, published by the coordinator, compared with the live artifacts by sha256, then pinned. A new board, "Category · desktop · with a banner (Sale)". The canvas also brought #781's "40%".
- **The manifest got stricter:** the phone's product boards now compare the breadcrumb, which they left out while the board drew two lines.

**Verified:** on the fixture origin with `next start`, in this session's container (Chromium 159, not the build Playwright 1.65 pins): the new tests in `listing-canvas.spec.ts` and `keyboard.spec.ts`, and the `static-shell` and `first-paint` specs. Unit tests for the breadcrumb's widths and the new colour's contrast. The boards, the byte budgets and the whole browser suite are CI's.

**Later:** the editor's canvas shows a category's leading image uncropped; an editor sees the 320 px in the full-page preview (tested in `editor-preview.spec.ts`; without the change it drew 688 px at 1440) and on the page.
