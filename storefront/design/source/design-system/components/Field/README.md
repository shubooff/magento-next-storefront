# Field

A labelled form control (Input, Select) with optional help text and an error. The control gets its `id`, `aria-describedby` and invalid state from the field.

- Provide: `id`, `label`, the control as the only child, and optionally `description` and `error` (all from the message catalogue).
- The label sits above the control, always visible; placeholders are examples, never labels.
- An error is a 2 px `destructive` border **and** a line under the field with `circle-alert` and words that say how to fix it ("Enter a postcode like 10115"). Colour is never the only cue.
- Inputs are `input`-outlined (3:1), 36 px high, `radius-md`. Focus is the solid ink `ring`.
- Ask for as little as possible; guest checkout by default.
