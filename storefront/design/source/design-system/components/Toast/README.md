# Toast

A brief confirmation or failure after an action: Added to cart, Couldn't update your cart.

- Provide: `title`, optional `description` and `action` (a small button), `tone` (`default`, `success`, `warning`, `destructive`) and `closeLabel`.
- The tone shows as an icon and, for failures, a `destructive` border and title. Failures use `role="alert"`, the rest `role="status"`.
- Toasts never carry the only copy of an error that blocks checkout; that sits inline too.
