# Button

Actions, from the one vermilion call to action down to quiet ghost controls; also the icon button.

- Provide: `variant` (`default` vermilion, `outline`, `secondary`, `ghost`, `destructive`, `link`), `size` (`sm` 32 px, `default` 36 px, `lg` 44 px, `icon`), an optional Lucide `icon` / `iconEnd`, and the label from the message catalogue. An icon-only button (`size="icon"`) needs `aria-label`.
- Use `default` (vermilion) once per view, for the main action: Add to cart, Checkout, Place order. Everything else is `outline`, `secondary` or `ghost`.
- `destructive` is a 10 % crimson tint with crimson text, for Remove and Delete; it never competes with the vermilion action.
- Labels wrap (`wrap-label`) and the button grows (`min-height`); never truncate a label. `lg` on touch layouts gives a 44 px target.
- Disabled is 50 % opacity; pair it with a reason nearby (Choose a size).
