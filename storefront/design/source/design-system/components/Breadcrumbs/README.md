# Breadcrumbs

The category path above a category or product title.

- Provide: `label` for the landmark and `items` (`label`, `href`); the last item is the current page (`aria-current`).
- 13 px `muted-foreground` links, `foreground` for the current page, a chevron between. Always one line.
- Too long for the line: the current page is shortened first, with "…", because its name stands right below as the heading. When fewer than about eight letters of it would be left, the first parts after "Home" give way, each as a whole, to one "…" (an item `{ more: true }`). No other part is ever cut.
