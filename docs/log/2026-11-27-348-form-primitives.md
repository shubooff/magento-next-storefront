### 2026-11-27 — #348 Shop forms on the form primitives and React Hook Form

Issue #348 (spec 00 section 3.1, spec 07 section 4, spec 11 section 5.7; D-115, D-121).

The owner's decisions during the work:
- shadcn's, Base UI's and React Hook Form's guidance for the forms;
- on 2026-11-26, React Hook Form on the shop's forms with a 290 KB budget where it loads;
- on 2026-11-27, React Hook Form only for forms with two or more fields.

- **Primitives (`components/ui/`, each look a `cva` variant):**
  - `Input`: `default` is `nl-input`; `bare`; size `sm`.
  - `Label`: `field`; `choice`; size `sm`.
  - `Field`: restyled to `nl-field`, with no group role.
  - `Checkbox` and `RadioGroupItem`: the native input visually hidden and its box or dot drawn, as the design system's `nl-check` (the SignIn boards' layout check compares the hidden input).
  - New `NativeSelect`.
  - `number-field-variants.ts`, the classes of the quantity field and the `nl-stepper`, both native in the shop. Base UI's `NumberField` stays for the design preview.
  - `toggle-variants.ts`, with the buy box's `option` and `swatch`.
- **Forms:**
  - Every form sent to a Server Action is shadcn's Field. Its rules come from `lib/customer/limits.ts` and `MAX_COUPON_CODE_LENGTH`, which the strict Zod schemas use too, and those schemas are server-only, so there is no Zod in the browser.
  - Refusals show on the field or as the form's error. The pending state is a `useTransition` around the send, and `leave(next)` keeps it through a hard navigation.
  - Sign-in, registration and the new password (two or more fields) are `useServerForm`: React Hook Form 7.92.0 with `Controller` and `setError` (`components/account/rhf-fields.tsx`).
  - The coupon and the reset link (one field) are `useFieldForm`, with no form library.
  - `applyCoupon` answers Magento's message and no longer leaves `coupon.pending` set when the bot check throws.
  - `purchase-options-form.tsx` and `label.tsx` lost a `"use client"` they did not need.
- **Moved onto the primitives:**
  - the buy box: the bundle's drop-down, radios and checkboxes, the downloadable links, the quantity fields, the configurable option values (`toggleVariants`), and the stepper (shared with the cart);
  - the search fields;
  - the editor's labels, select, messages and hints.
  The coupon field's board region now selects `[data-slot="coupon-row"]`.
- **The JS budget:**
  - `JS_BUDGET_EXCEPTIONS` and `budgetsFor()` in `design/manifest.ts` give 290 KB to the account routes whose forms have two or more fields (`/sign-in`, `/register`, `/customer/account/createPassword`). Every other route keeps 280 KB.
  - New performance checks: `sign-in` (290), `forgot-password` (280), and `cart` (280; expected to fail under #375, over 280 on `main` before this change).
  - Links into the account area prefetch only on hover (the Link wrapper). In view, a guest's prefetch of `/account` followed the redirect to `/sign-in` and loaded its forms: through the header's link on every route, and through the footer's on short pages.
  - Lab bytes (`test:design --bytes-only`), `main` `c1c50c13` → this branch: `/sign-in` 268.7 → 284.7 KB, `/forgot-password` 271.6 → 269.1, `/cart` 281.4 → 284.6, home 265.6 → 266.0; category, product and search 277.0. D-121 has the earlier steps.
  - The cart's +3.2 KB is the primitives themselves (`Field` +1.4, the `Input`, `Label` and number-field variants +1.3, `useFieldForm` 0.5), found by comparing the scripts each build loads in the lab, two runs each.
- **The final pull request check's deferred boards** (14 boards, run on their own): the SignIn boards' register region compared the board's visually hidden checkbox with a visible one, so `Checkbox` and `RadioGroupItem` now hide the native input and draw the box as `nl-check` does, and the bundle and downloadable browser tests check them with `force`. The cart drawer's updating board fails its drawer-foot tab order on `main` too, filed as #376.
- **Second review round** (on `b19dac6c` and `c63d8be3`, 4 findings, each fixed or answered):
  - `useFieldForm` clears the last send's form error on every send (unit test `field-form.test.tsx`, fixture-origin spec `forgot-password.spec.ts`, which also covers the rule and the sent link).
  - The 290 KB exception no longer lists `/account` (no form there).
  - Spec 02 section 7 has the Link wrapper's account rule.
  - The cart's +3.2 KB, explained above.
- **Review round** (an independent `/code-review high`, 6 findings, each fixed):
  - A field the action refuses that is not in the form (the reset link's token, a long `next`) is no longer marked, which had blocked every later send. A refused token reads as an expired link, and a `next` over `NEXT_MAX_LENGTH` is not sent (e2e: the refused token, sent twice).
  - `leave` settles on `pagehide` or after 10 s, so its transition always ends (unit test).
  - A value over its limit says so (`account.tooLong`, `cart.codeTooLong`; e2e: the long password).
  - The header comment, Field's checkbox and radio alignment (by `data-slot`), and `Label`'s `"use client"`.
- **The first pull request check** (on `1bddef86`, after merging `main`) found:
  - the new-password board's label gap and a nameless group (`Field` and `Label` fixed);
  - four browser tests that counted the page's own cart-summary action, used a low-stock variant, or read a class string (the tests fixed);
  - the cart's 298.2 KB (React Hook Form on the coupon), which led to the owner's one-field rule.
- **Tests:**
  - Account forms: a field refused in the browser (its message, `aria-invalid`, focus, description, no request), the newsletter checkbox by label click and Space, the refused token sent twice, the long password.
  - Fixture-origin cart: the empty coupon code, and the buy box's stepper (buttons, arrow keys, a typed quantity with Enter, an emptied field put back, the tab order).
  - Unit tests: the option values' state attributes, `applyCoupon`'s answer and pending state, `leave`, the Link wrapper's account rule, and the budget exceptions.
- **Verified:**
  - `check:local --commit`: passed.
  - The pull request check on the final head, and the boards it defers over its time budget (SignIn, the password pages, the product type and product boards, the cart drawer): in the pull request's comments.
