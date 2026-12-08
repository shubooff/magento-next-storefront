# Dialog

A modal decision or form on `popover`, over the `overlay` scrim, with `shadow-lg`. Sheets and the cart drawer share the surface, scrim and shadow, sliding in from an edge over `duration-slow`.

- Provide: `title`, optional `description`, content, a `footer` of buttons, and `closeLabel` (no close button without it).
- Focus is trapped inside and returns to the trigger on close; Escape closes.
- At most one vermilion button in the footer; Cancel is `outline` or `ghost`.
