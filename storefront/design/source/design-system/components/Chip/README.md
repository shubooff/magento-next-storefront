# Chip

A pressed filter option (shadcn `toggle`): sizes, quick filters above the grid. Results update instantly.

- Provide: the label, optionally `count` and `defaultPressed`.
- Pressed is inverted ink (`foreground` fill, `background` text) **plus** a check icon, so the state never depends on colour. `aria-pressed` carries it for assistive tech.
- Chips wrap onto new rows; their labels wrap too.
